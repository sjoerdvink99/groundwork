import asyncio
import logging
import uuid

import numpy as np
from groundwork_shared.enums import PipelineStage
from groundwork_shared.models import ClaimModel, CrossDocRelationModel
from groundwork_shared.schemas import CrossDocRelationResult
from openai import APIConnectionError, APITimeoutError, InternalServerError, RateLimitError
from sqlalchemy import select, tuple_
from sqlalchemy.dialects.postgresql import insert

from groundwork_worker._db import get_session
from groundwork_worker._qdrant import (
    COMPONENTS_COLLECTION,
    component_filter,
    get_qdrant_client,
)
from groundwork_worker.app import celery_app
from groundwork_worker.llm import extraction_config, get_llm_backend, structured_completion
from groundwork_worker.progress import RedisReporter, mark_stage
from groundwork_worker.prompts.relations import build_relation_prompt
from groundwork_worker.reporting import SilentReporter, StageReporter

logger = logging.getLogger(__name__)


@celery_app.task(
    name="groundwork_worker.tasks.relate.detect_relations",
    bind=True,
    autoretry_for=(RateLimitError, APIConnectionError, APITimeoutError, InternalServerError),
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def detect_relations(self, run_id: str, corpus_id: str, session_id: str | None = None) -> dict:
    asyncio.run(_relate_and_mark(run_id, corpus_id, session_id))
    return {"corpus_id": corpus_id}


async def _relate_and_mark(run_id: str, corpus_id: str, session_id: str | None) -> None:
    await mark_stage(run_id, PipelineStage.RELATING, 0.8)
    await relate_corpus(corpus_id, reporter=RedisReporter(run_id), session_id=session_id)


async def _scroll_claim_points(corpus_id: str) -> list:
    qdrant = get_qdrant_client()
    points: list = []
    offset = None
    while True:
        batch, next_offset = await qdrant.scroll(
            collection_name=COMPONENTS_COLLECTION,
            scroll_filter=component_filter(corpus_id, "claim"),
            with_vectors=True,
            with_payload=True,
            limit=1000,
            offset=offset,
        )
        points.extend(batch)
        if next_offset is None:
            break
        offset = next_offset
    return points


async def relate_corpus(
    corpus_id: str,
    reporter: StageReporter | None = None,
    session_id: str | None = None,
) -> None:
    backend = get_llm_backend(session_id)
    config = extraction_config(session_id)
    progress = reporter or SilentReporter()
    progress.start("relate", 0)

    points = await _scroll_claim_points(corpus_id)
    if len(points) < 2:
        progress.finish("too few claims")
        return

    claim_ids = [uuid.UUID(p.id) for p in points]
    argument_ids = [uuid.UUID(p.payload["argument_id"]) for p in points]
    document_ids = [p.payload.get("document_id") for p in points]

    vectors = np.array([p.vector for p in points], dtype=np.float32)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    vectors = vectors / np.maximum(norms, 1e-8)
    sim_matrix = vectors @ vectors.T

    candidate_pairs = [
        (i, j)
        for i in range(len(points))
        for j in range(i + 1, len(points))
        if document_ids[i] != document_ids[j]
        and sim_matrix[i, j] >= config.relate_similarity_threshold
    ]
    if not candidate_pairs:
        progress.finish("no candidate pairs")
        return
    candidate_pairs.sort(key=lambda pair: float(sim_matrix[pair[0], pair[1]]), reverse=True)

    async with get_session() as session:
        texts_result = await session.execute(
            select(ClaimModel.id, ClaimModel.text).where(ClaimModel.id.in_(claim_ids))
        )
        text_by_claim = {row[0]: row[1] for row in texts_result.all()}

        existing_result = await session.execute(
            select(
                CrossDocRelationModel.source_argument_id,
                CrossDocRelationModel.target_argument_id,
            ).where(
                tuple_(
                    CrossDocRelationModel.source_argument_id,
                    CrossDocRelationModel.target_argument_id,
                ).in_([(argument_ids[i], argument_ids[j]) for i, j in candidate_pairs])
            )
        )
        existing_pairs = {
            (row.source_argument_id, row.target_argument_id) for row in existing_result.all()
        }

        new_pairs = [
            (i, j)
            for i, j in candidate_pairs
            if (argument_ids[i], argument_ids[j]) not in existing_pairs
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
                rel: CrossDocRelationResult | None = await structured_completion(
                    backend,
                    config.model,
                    [
                        {"role": "system", "content": prompt["system"]},
                        {"role": "user", "content": prompt["user"]},
                    ],
                    CrossDocRelationResult,
                )

            progress.advance(rel.relation_type.value if rel else "unrelated")
            if rel and rel.confidence > config.relate_confidence_threshold:
                return {
                    "source_argument_id": argument_ids[i],
                    "target_argument_id": argument_ids[j],
                    "relation_type": rel.relation_type.value,
                    "confidence": rel.confidence,
                }
            return None

        results = await asyncio.gather(*[classify_pair(i, j) for i, j in new_pairs])
        rows = [r for r in results if r is not None]

        if rows:
            stmt = insert(CrossDocRelationModel.__table__).values(rows).on_conflict_do_nothing()
            await session.execute(stmt)
            await session.commit()

        progress.finish(f"{len(rows)} relations from {len(new_pairs)} pairs")
