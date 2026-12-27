import asyncio
import uuid

import numpy as np
from groundwork_shared.enums import PipelineStage
from groundwork_shared.llm import RETRYABLE_MODEL_ERRORS
from groundwork_shared.models import ClaimModel, CrossDocRelationModel
from groundwork_shared.schemas import CrossDocRelationResult
from qdrant_client.models import Record
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from groundwork_worker._db import get_session
from groundwork_worker._qdrant import scroll_components
from groundwork_worker.app import celery_app
from groundwork_worker.config import get_config
from groundwork_worker.llm import as_messages, extraction_model
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.progress import RedisReporter, mark_stage
from groundwork_worker.prompts.relations import build_relation_prompt
from groundwork_worker.reporting import SilentReporter, StageReporter


@celery_app.task(
    name="groundwork_worker.tasks.relate.detect_relations",
    bind=True,
    autoretry_for=RETRYABLE_MODEL_ERRORS,
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def detect_relations(self, run_id: str, corpus_id: str, session_id: str | None = None) -> dict:
    asyncio.run(_relate_and_mark(run_id, corpus_id, session_id))
    return {"corpus_id": corpus_id}


async def _relate_and_mark(run_id: str, corpus_id: str, session_id: str | None) -> None:
    await mark_stage(run_id, PipelineStage.RELATING, 0.75)
    metrics = RunMetrics(run_id)
    async with metrics.stage("relate"):
        await relate_corpus(corpus_id, reporter=RedisReporter(run_id), session_id=session_id)
    await metrics.flush()


def _oldest_first(point: Record) -> tuple[int, str]:
    year = (point.payload or {}).get("publication_year")
    return (year or 0, str(point.id))


def nearest_pairs(similarity: np.ndarray, document_ids: list[str]) -> list[tuple[int, int]]:
    documents = np.array(document_ids)
    pairs: set[tuple[int, int]] = set()
    for claim, document in enumerate(document_ids):
        for other in set(document_ids) - {document}:
            members = np.flatnonzero(documents == other)
            nearest = int(members[np.argmax(similarity[claim, members])])
            pairs.add((min(claim, nearest), max(claim, nearest)))
    return sorted(pairs, key=lambda pair: (-float(similarity[pair]), pair))


async def relate_corpus(
    corpus_id: str,
    reporter: StageReporter | None = None,
    session_id: str | None = None,
) -> None:
    model = extraction_model(session_id)
    config = get_config()
    progress = reporter or SilentReporter()
    progress.start("relate", 0)

    points = await scroll_components(corpus_id, "claim")
    if len(points) < 2:
        progress.finish("too few claims")
        return

    points.sort(key=_oldest_first)
    payloads = [p.payload or {} for p in points]
    claim_ids = [uuid.UUID(str(p.id)) for p in points]
    argument_ids = [uuid.UUID(payload["argument_id"]) for payload in payloads]
    document_ids = [str(payload.get("document_id")) for payload in payloads]

    vectors = np.array([p.vector for p in points], dtype=np.float32)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    vectors = vectors / np.maximum(norms, 1e-8)
    sim_matrix = vectors @ vectors.T

    candidate_pairs = nearest_pairs(sim_matrix, document_ids)
    if not candidate_pairs:
        progress.finish("no candidate pairs")
        return

    async with get_session() as session:
        texts_result = await session.execute(
            select(ClaimModel.id, ClaimModel.text).where(ClaimModel.id.in_(claim_ids))
        )
        text_by_claim = {row[0]: row[1] for row in texts_result.all()}

        existing_result = await session.execute(
            select(
                CrossDocRelationModel.source_argument_id,
                CrossDocRelationModel.target_argument_id,
            ).where(CrossDocRelationModel.source_argument_id.in_(argument_ids))
        )
        existing_pairs = {
            frozenset((row.source_argument_id, row.target_argument_id))
            for row in existing_result.all()
        }

        new_pairs = [
            (i, j)
            for i, j in candidate_pairs
            if frozenset((argument_ids[i], argument_ids[j])) not in existing_pairs
            and text_by_claim.get(claim_ids[i])
            and text_by_claim.get(claim_ids[j])
        ][: config.relate_max_pairs]
        if not new_pairs:
            progress.finish("no new pairs")
            return

        sem = asyncio.Semaphore(config.relate_concurrency)
        progress.start("relate", len(new_pairs))

        async def classify_pair(i: int, j: int) -> dict | None:
            async with sem:
                prompt = build_relation_prompt(
                    text_by_claim[claim_ids[i]], text_by_claim[claim_ids[j]]
                )
                rel: CrossDocRelationResult | None = await model.structured(
                    as_messages(prompt), CrossDocRelationResult
                )

            relation = rel.relation_type if rel else None
            progress.advance(relation.value if relation else "unrelated")
            if rel and relation and rel.confidence > config.relate_confidence_threshold:
                return {
                    "source_argument_id": argument_ids[j],
                    "target_argument_id": argument_ids[i],
                    "relation_type": relation.value,
                    "confidence": rel.confidence,
                }
            return None

        results = await asyncio.gather(*[classify_pair(i, j) for i, j in new_pairs])
        rows = [r for r in results if r is not None]

        if rows:
            await session.execute(insert(CrossDocRelationModel).on_conflict_do_nothing(), rows)
            await session.commit()

        progress.finish(f"{len(rows)} relations from {len(new_pairs)} pairs")
