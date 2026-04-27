import asyncio
import logging
import uuid

import numpy as np
from groundwork_shared.enums import PipelineStage
from groundwork_shared.models import WarrantSimilarityModel
from sqlalchemy.dialects.postgresql import insert

from groundwork_worker._db import get_session
from groundwork_worker._qdrant import (
    COMPONENTS_COLLECTION,
    component_filter,
    get_qdrant_client,
)
from groundwork_worker.app import celery_app
from groundwork_worker.config import get_config
from groundwork_worker.progress import DOCUMENT_PHASE_WEIGHT, RedisReporter, mark_stage

logger = logging.getLogger(__name__)


@celery_app.task(
    name="groundwork_worker.tasks.similarities.compute_warrant_similarities", bind=True
)
def compute_warrant_similarities(self, run_id: str, corpus_id: str) -> dict:
    reporter = RedisReporter(run_id)
    reporter.start("similarities", 1)
    asyncio.run(_compute_and_mark(run_id, corpus_id))
    reporter.finish("done")
    return {"corpus_id": corpus_id}


async def _compute_and_mark(run_id: str, corpus_id: str) -> None:
    await mark_stage(run_id, PipelineStage.CLUSTERING, DOCUMENT_PHASE_WEIGHT + 0.05)
    await compute_similarities(corpus_id)


async def compute_similarities(corpus_id: str) -> None:
    config = get_config()
    qdrant = get_qdrant_client()

    points: list = []
    offset = None
    while True:
        batch, next_offset = await qdrant.scroll(
            collection_name=COMPONENTS_COLLECTION,
            scroll_filter=component_filter(corpus_id, "warrant"),
            with_vectors=True,
            with_payload=False,
            limit=1000,
            offset=offset,
        )
        points.extend(batch)
        if next_offset is None:
            break
        offset = next_offset

    if len(points) < 2:
        return

    ids = [uuid.UUID(p.id) for p in points]
    vectors = np.array([p.vector for p in points], dtype=np.float32)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    vectors = vectors / np.maximum(norms, 1e-8)
    sim_matrix = np.dot(vectors, vectors.T)

    rows: list[dict] = []
    n = len(ids)
    for i in range(n):
        for j in range(i + 1, n):
            score = float(sim_matrix[i, j])
            if score >= config.warrant_similarity_threshold:
                a, b = ids[i], ids[j]
                if a > b:
                    a, b = b, a
                rows.append({"warrant_id_a": a, "warrant_id_b": b, "similarity": score})

    if not rows:
        return

    async with get_session() as session:
        async with session.begin():
            stmt = insert(WarrantSimilarityModel.__table__).values(rows)
            stmt = stmt.on_conflict_do_update(
                index_elements=["warrant_id_a", "warrant_id_b"],
                set_={"similarity": stmt.excluded.similarity},
            )
            await session.execute(stmt)
