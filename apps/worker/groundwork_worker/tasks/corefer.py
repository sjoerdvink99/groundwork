import asyncio
import logging
import uuid
from collections import defaultdict
from dataclasses import dataclass

import numpy as np
from groundwork_shared.enums import ComponentOrigin, PipelineStage, RelationSource
from groundwork_shared.llm import ChatModel
from groundwork_shared.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    DocumentModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    SegmentModel,
    WarrantModel,
)
from sqlalchemy import case, delete, func, literal, null, select, update
from sqlalchemy.dialects import postgresql

from groundwork_worker._db import get_session
from groundwork_worker._qdrant import merge_argument_components, scroll_components
from groundwork_worker.app import celery_app
from groundwork_worker.config import PipelineConfig, get_config
from groundwork_worker.llm import (
    as_messages,
    extraction_model,
    gather_bounded,
)
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.progress import DOCUMENT_PHASE_WEIGHT, RedisReporter, mark_stage
from groundwork_worker.prompts.corefer import build_claim_identity_prompt
from groundwork_worker.prompts.schemas import ClaimIdentityOutput
from groundwork_worker.reporting import SilentReporter, StageReporter

logger = logging.getLogger(__name__)

_KEPT = -1


@dataclass
class _Candidate:
    survivor: uuid.UUID
    duplicate: uuid.UUID
    survivor_text: str
    duplicate_text: str


@celery_app.task(name="groundwork_worker.tasks.corefer.merge_coreferent_claims", bind=True)
def merge_coreferent_claims(
    self, run_id: str, corpus_id: str, session_id: str | None = None
) -> dict:
    reporter = RedisReporter(run_id)
    asyncio.run(_merge_and_mark(run_id, corpus_id, session_id, reporter))
    return {"corpus_id": corpus_id}


async def _merge_and_mark(
    run_id: str, corpus_id: str, session_id: str | None, reporter: StageReporter
) -> None:
    await mark_stage(run_id, PipelineStage.COREFERRING, DOCUMENT_PHASE_WEIGHT + 0.02)
    metrics = RunMetrics(run_id)
    async with metrics.stage("corefer"):
        await corefer_corpus(corpus_id, reporter, session_id, metrics)
        await resolve_backings(corpus_id, metrics)
    await metrics.flush()


async def corefer_corpus(
    corpus_id: str,
    reporter: StageReporter | None = None,
    session_id: str | None = None,
    metrics: RunMetrics | None = None,
) -> None:
    config = get_config()
    progress = reporter or SilentReporter()
    counter = metrics or RunMetrics(None)

    candidates = await _candidate_pairs(corpus_id, config)
    progress.start("corefer", len(candidates))
    if not candidates:
        progress.finish("no duplicate claims")
        return

    model = extraction_model(session_id)
    verdicts = await gather_bounded(
        candidates,
        config.extract_concurrency,
        lambda candidate: _same_assertion(model, candidate, counter),
        on_result=lambda candidate, _: progress.advance(candidate.duplicate_text),
    )

    merged = 0
    absorbed: set[uuid.UUID] = set()
    for candidate, verdict in zip(candidates, verdicts, strict=True):
        if verdict is None or not verdict.same_assertion:
            continue
        if candidate.duplicate in absorbed or candidate.survivor in absorbed:
            continue
        await _merge(candidate)
        absorbed.add(candidate.duplicate)
        merged += 1

    counter.count("claims.merged", merged)
    progress.finish(f"{merged} claims merged")


async def _candidate_pairs(corpus_id: str, config: PipelineConfig) -> list[_Candidate]:
    points = await scroll_components(corpus_id, "claim")

    by_document: dict[str, list] = defaultdict(list)
    for point in points:
        document_id = (point.payload or {}).get("document_id")
        if document_id and point.vector is not None:
            by_document[document_id].append(point)

    profile = await _argument_profile(corpus_id)
    scored: list[tuple[float, _Candidate]] = []

    for group in by_document.values():
        if len(group) < 2:
            continue
        matrix = np.array([point.vector for point in group], dtype=np.float32)
        matrix /= np.linalg.norm(matrix, axis=1, keepdims=True) + 1e-9
        similarity = matrix @ matrix.T
        for i in range(len(group)):
            for j in range(i + 1, len(group)):
                score = float(similarity[i, j])
                if score < config.corefer_similarity_threshold:
                    continue
                left = uuid.UUID(group[i].payload["argument_id"])
                right = uuid.UUID(group[j].payload["argument_id"])
                if left == right or left not in profile or right not in profile:
                    continue
                if profile[right][0] < profile[left][0]:
                    left, right = right, left
                if profile[right][0] == _KEPT:
                    continue
                scored.append(
                    (
                        score,
                        _Candidate(
                            survivor=left,
                            duplicate=right,
                            survivor_text=profile[left][1],
                            duplicate_text=profile[right][1],
                        ),
                    )
                )

    scored.sort(key=lambda item: item[0], reverse=True)
    return [candidate for _, candidate in scored[: config.corefer_max_pairs]]


async def _argument_profile(corpus_id: str) -> dict[uuid.UUID, tuple[int, str]]:
    async with get_session() as session:
        result = await session.execute(
            select(
                ArgumentModel.id,
                func.coalesce(SegmentModel.ordinal, _KEPT),
                ClaimModel.text,
            )
            .outerjoin(SegmentModel, ArgumentModel.segment_id == SegmentModel.id)
            .join(ClaimModel, ClaimModel.argument_id == ArgumentModel.id)
            .where(ArgumentModel.corpus_id == uuid.UUID(corpus_id))
        )
        return {row[0]: (row[1], row[2]) for row in result.all()}


async def _same_assertion(
    model: ChatModel,
    candidate: _Candidate,
    metrics: RunMetrics,
) -> ClaimIdentityOutput | None:
    prompt = build_claim_identity_prompt(candidate.survivor_text, candidate.duplicate_text)
    metrics.count("llm.corefer_calls", 1)
    return await model.structured(as_messages(prompt), ClaimIdentityOutput)


async def _merge(candidate: _Candidate) -> None:
    async with get_session() as session:
        survivor_claim = (
            (
                await session.execute(
                    select(ClaimModel).where(ClaimModel.argument_id == candidate.survivor)
                )
            )
            .scalars()
            .first()
        )
        if survivor_claim is None:
            return

        duplicate_claims = (
            (
                await session.execute(
                    select(ClaimModel).where(ClaimModel.argument_id == candidate.duplicate)
                )
            )
            .scalars()
            .all()
        )
        survivor_claim.merged_quotes = [
            *survivor_claim.merged_quotes,
            *(
                anchor
                for claim in duplicate_claims
                for anchor in (_anchor_of(claim), *claim.merged_quotes)
                if anchor
            ),
        ]

        await session.execute(
            update(WarrantModel)
            .where(
                WarrantModel.argument_id == candidate.duplicate,
                WarrantModel.origin == ComponentOrigin.ANNOTATED,
            )
            .values(argument_id=candidate.survivor)
        )
        warrant_id = await _adopt_warrant(session, candidate)
        retired_warrants = await session.scalars(
            select(WarrantModel.id).where(WarrantModel.argument_id == candidate.duplicate)
        )
        retired = [str(cid) for cid in (*(c.id for c in duplicate_claims), *retired_warrants.all())]

        for model in (GroundsModel, QualifierModel):
            await session.execute(
                update(model)
                .where(model.argument_id == candidate.duplicate)
                .values(argument_id=candidate.survivor)
            )

        await session.execute(
            update(BackingModel)
            .where(BackingModel.argument_id == candidate.duplicate)
            .values(
                argument_id=candidate.survivor,
                warrant_id=case(
                    (BackingModel.warrant_id.is_not(None), _uuid_literal(warrant_id)),
                    else_=null(),
                ),
            )
        )

        await session.execute(
            update(RebuttalModel)
            .where(RebuttalModel.argument_id == candidate.duplicate)
            .values(
                argument_id=candidate.survivor,
                target_claim_id=case(
                    (
                        RebuttalModel.target_claim_id.is_not(None),
                        _uuid_literal(survivor_claim.id),
                    ),
                    else_=null(),
                ),
                target_warrant_id=case(
                    (RebuttalModel.target_warrant_id.is_not(None), _uuid_literal(warrant_id)),
                    else_=null(),
                ),
            )
        )

        await session.execute(delete(ArgumentModel).where(ArgumentModel.id == candidate.duplicate))
        await session.commit()

    try:
        await merge_argument_components(str(candidate.duplicate), str(candidate.survivor), retired)
    except Exception:
        logger.warning("corefer_vector_cleanup_failed", exc_info=True)


def _uuid_literal(value: uuid.UUID | None):
    return literal(value, postgresql.UUID(as_uuid=True))


def _anchor_of(claim: ClaimModel) -> dict | None:
    if not claim.quote:
        return None
    return {
        "quote": claim.quote,
        "quote_start": claim.quote_start,
        "quote_end": claim.quote_end,
        "block_id": str(claim.block_id) if claim.block_id else None,
    }


async def _adopt_warrant(session, candidate: _Candidate) -> uuid.UUID | None:
    survivor_warrant = (
        await session.execute(
            select(WarrantModel.id).where(WarrantModel.argument_id == candidate.survivor).limit(1)
        )
    ).scalar_one_or_none()
    if survivor_warrant is not None:
        return survivor_warrant

    adopted = (
        await session.execute(
            select(WarrantModel.id).where(WarrantModel.argument_id == candidate.duplicate).limit(1)
        )
    ).scalar_one_or_none()
    if adopted is None:
        return None

    await session.execute(
        update(WarrantModel)
        .where(WarrantModel.id == adopted)
        .values(argument_id=candidate.survivor)
    )
    return adopted


async def resolve_backings(corpus_id: str, metrics: RunMetrics | None = None) -> None:
    counter = metrics or RunMetrics(None)
    async with get_session() as session:
        documents = await session.execute(
            select(DocumentModel.id, DocumentModel.title, DocumentModel.filename).where(
                DocumentModel.corpus_id == uuid.UUID(corpus_id)
            )
        )
        catalogue = [(row[0], _tokens(row[1]), _tokens(row[2])) for row in documents.all()]

        result = await session.execute(
            select(BackingModel, ArgumentModel.document_id)
            .join(ArgumentModel, BackingModel.argument_id == ArgumentModel.id)
            .where(ArgumentModel.corpus_id == uuid.UUID(corpus_id))
        )
        resolved = 0
        for backing, own_document_id in result.all():
            if not backing.source_ref:
                continue
            reference = _tokens(backing.source_ref)
            if not reference:
                continue
            match = next(
                (
                    document_id
                    for document_id, title, filename in catalogue
                    if document_id != own_document_id
                    and any(name and name <= reference for name in (title, filename))
                ),
                None,
            )
            if match is not None:
                backing.source = str(RelationSource.CORPUS)
                backing.source_document_id = match
                resolved += 1
        counter.count("backings.resolved_to_corpus", resolved)
        await session.commit()


def _tokens(value: str | None) -> set[str]:
    if not value:
        return set()
    words = {word.strip(".,;:()[]").lower() for word in value.split()}
    return {word for word in words if len(word) > 3}
