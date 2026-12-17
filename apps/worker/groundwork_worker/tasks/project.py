import asyncio
import uuid

import numpy as np
import umap
from groundwork_shared.enums import PipelineStage
from groundwork_shared.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    WarrantModel,
)
from openai import APIConnectionError, APITimeoutError, InternalServerError, RateLimitError
from sqlalchemy import select, update

from groundwork_worker._db import get_session
from groundwork_worker._qdrant import COMPONENTS_COLLECTION, get_qdrant_client
from groundwork_worker.app import celery_app
from groundwork_worker.config import get_config
from groundwork_worker.llm import embed_texts, get_embedding_client
from groundwork_worker.progress import RedisReporter, mark_stage

_UMAP_MIN_SAMPLES = 4

_PANEL_GROUPS: list[list[type]] = [
    [ClaimModel],
    [GroundsModel, BackingModel],
    [WarrantModel],
    [QualifierModel, RebuttalModel],
]


@celery_app.task(
    name="groundwork_worker.tasks.project.project_corpus",
    bind=True,
    autoretry_for=(RateLimitError, APIConnectionError, APITimeoutError, InternalServerError),
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def project_corpus(self, run_id: str, corpus_id: str) -> dict:
    reporter = RedisReporter(run_id)
    reporter.start("project", 1)
    asyncio.run(_project_and_mark(run_id, corpus_id))
    reporter.finish("done")
    return {"corpus_id": corpus_id}


async def _project_and_mark(run_id: str, corpus_id: str) -> None:
    await mark_stage(run_id, PipelineStage.PROJECTING, 0.93)
    await project_corpus_spaces(corpus_id)


async def _embed(texts: list[str]) -> list[list[float]]:
    client = get_embedding_client()
    config = get_config()
    return await embed_texts(client, config.embedding_model, texts)


async def _indexed_vectors(component_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[float]]:
    if not component_ids:
        return {}
    client = get_qdrant_client()
    try:
        records = await client.retrieve(
            collection_name=COMPONENTS_COLLECTION,
            ids=[str(cid) for cid in component_ids],
            with_vectors=True,
            with_payload=False,
        )
    except Exception:
        return {}
    vectors: dict[uuid.UUID, list[float]] = {}
    for record in records:
        if isinstance(record.vector, list):
            vector = [value for value in record.vector if isinstance(value, float)]
            vectors[uuid.UUID(str(record.id))] = vector
    return vectors


async def _vectors_for(group: list[tuple[type, uuid.UUID, str]]) -> list[list[float]]:
    indexed = await _indexed_vectors([row_id for _, row_id, _ in group])
    missing = [
        (index, text) for index, (_, row_id, text) in enumerate(group) if row_id not in indexed
    ]
    fresh = await _embed([text for _, text in missing]) if missing else []
    embeddings: list[list[float]] = [[] for _ in group]
    for (index, _), vector in zip(missing, fresh):
        embeddings[index] = vector
    for index, (_, row_id, _) in enumerate(group):
        if row_id in indexed:
            embeddings[index] = indexed[row_id]
    return embeddings


def _umap_coords(embeddings: list[list[float]]) -> list[tuple[float, float]] | None:
    n = len(embeddings)
    if n < _UMAP_MIN_SAMPLES:
        return None
    matrix = np.array(embeddings, dtype=np.float32)
    reducer = umap.UMAP(
        n_components=2,
        n_neighbors=min(15, n - 1),
        min_dist=0.1,
        metric="cosine",
        random_state=42,
    )
    try:
        raw = np.asarray(reducer.fit_transform(matrix), dtype=np.float32)
    except Exception:
        return None
    if np.isnan(raw).any():
        return None
    result = np.empty_like(raw)
    for dim in range(2):
        col = raw[:, dim]
        lo, hi = float(col.min()), float(col.max())
        result[:, dim] = 0.05 + (col - lo) / (hi - lo) * 0.9 if hi > lo else 0.5
    return [(float(result[i, 0]), float(result[i, 1])) for i in range(n)]


async def project_corpus_spaces(corpus_id: str) -> None:
    corpus_uuid = uuid.UUID(corpus_id)

    groups: list[list[tuple[type, uuid.UUID, str]]] = []
    async with get_session() as session:
        for model_classes in _PANEL_GROUPS:
            group: list[tuple[type, uuid.UUID, str]] = []
            for model_class in model_classes:
                result = await session.execute(
                    select(model_class.id, model_class.text)
                    .join(ArgumentModel, model_class.argument_id == ArgumentModel.id)
                    .where(ArgumentModel.corpus_id == corpus_uuid)
                    .order_by(model_class.id)
                )
                for row_id, text in result.all():
                    group.append((model_class, row_id, text))
            groups.append(group)

    updates: list[tuple[type, uuid.UUID, float, float]] = []
    for group in groups:
        if not group:
            continue
        embeddings = await _vectors_for(group)
        coords = _umap_coords(embeddings)
        if coords is None:
            continue
        for (model_class, row_id, _), (x, y) in zip(group, coords):
            updates.append((model_class, row_id, x, y))

    if not updates:
        return

    async with get_session() as session:
        async with session.begin():
            for model_class, row_id, x, y in updates:
                await session.execute(
                    update(model_class)
                    .where(model_class.id == row_id)
                    .values(projection_x=x, projection_y=y)
                )
