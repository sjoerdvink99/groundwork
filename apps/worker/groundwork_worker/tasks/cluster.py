import asyncio
import logging
import uuid

import hdbscan
import numpy as np
import umap
from groundwork_shared.enums import PipelineStage
from groundwork_shared.models import ClaimModel, TopicClusterModel
from openai import APIConnectionError, APITimeoutError, InternalServerError, RateLimitError
from sqlalchemy import delete, select, update

from groundwork_worker._db import get_session
from groundwork_worker._qdrant import (
    COMPONENTS_COLLECTION,
    component_filter,
    get_qdrant_client,
)
from groundwork_worker.app import celery_app
from groundwork_worker.llm import (
    LlmBackend,
    extraction_config,
    get_llm_backend,
    structured_completion,
)
from groundwork_worker.progress import RedisReporter, mark_stage
from groundwork_worker.prompts.cluster_labels import build_cluster_labels_prompt
from groundwork_worker.prompts.schemas import ClusterLabelsOutput

logger = logging.getLogger(__name__)

_MIN_POINTS = 5
_LABEL_SAMPLES = 3
_FALLBACK_LABEL_WORDS = 5
_FALLBACK_LABEL_CHARS = 60
_LABEL_STOPWORDS = frozenset(
    {"a", "an", "the", "is", "are", "was", "were", "be", "been", "to", "of", "for", "and", "that"}
)


@celery_app.task(
    name="groundwork_worker.tasks.cluster.cluster_claims",
    bind=True,
    autoretry_for=(RateLimitError, APIConnectionError, APITimeoutError, InternalServerError),
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def cluster_claims(self, run_id: str, corpus_id: str, session_id: str | None = None) -> dict:
    reporter = RedisReporter(run_id)
    reporter.start("cluster", 1)
    asyncio.run(_cluster_and_mark(run_id, corpus_id, session_id))
    reporter.finish("done")
    return {"corpus_id": corpus_id}


async def _cluster_and_mark(run_id: str, corpus_id: str, session_id: str | None) -> None:
    await mark_stage(run_id, PipelineStage.CLUSTERING, 0.7)
    await cluster_corpus(corpus_id, session_id=session_id)


async def _scroll_points(corpus_id: str) -> list:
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


def _assign_clusters(points: list, min_cluster_size: int, umap_components: int) -> dict[int, list]:
    vectors = np.array([p.vector for p in points], dtype=np.float32)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    vectors = vectors / np.maximum(norms, 1e-8)

    if len(points) > umap_components + 1:
        reducer = umap.UMAP(
            n_components=min(umap_components, len(points) - 2),
            n_neighbors=min(15, len(points) - 1),
            min_dist=0.0,
            metric="cosine",
            random_state=42,
        )
        clustering_space = reducer.fit_transform(vectors)
    else:
        clustering_space = vectors

    clusterer = hdbscan.HDBSCAN(min_cluster_size=min_cluster_size, metric="euclidean")
    labels = clusterer.fit_predict(clustering_space)

    clusters: dict[int, list] = {}
    for point, label, vector in zip(points, labels, vectors):
        if label == -1:
            continue
        clusters.setdefault(label, []).append((point, vector))
    return clusters


def _representative_claim_id(members: list) -> uuid.UUID:
    vectors = np.array([vector for _, vector in members], dtype=np.float32)
    centroid = vectors.mean(axis=0)
    centroid_norm = np.linalg.norm(centroid)
    if centroid_norm > 0:
        sims = vectors @ (centroid / centroid_norm)
        best = int(np.argmax(sims))
    else:
        best = 0
    return uuid.UUID(members[best][0].id)


def _sample_claim_ids(members: list, representative_id: uuid.UUID) -> list[uuid.UUID]:
    ids = [representative_id]
    for point, _ in members:
        claim_id = uuid.UUID(point.id)
        if claim_id != representative_id:
            ids.append(claim_id)
        if len(ids) == _LABEL_SAMPLES:
            break
    return ids


async def _label_clusters(
    backend: LlmBackend, model: str, samples: dict[int, list[str]]
) -> dict[int, str]:
    populated = {label: claims for label, claims in samples.items() if claims}
    if not populated:
        return {}

    order = sorted(populated)
    prompt = build_cluster_labels_prompt([(i, populated[label]) for i, label in enumerate(order)])
    result = await structured_completion(
        backend,
        model,
        [
            {"role": "system", "content": prompt["system"]},
            {"role": "user", "content": prompt["user"]},
        ],
        ClusterLabelsOutput,
    )

    labels: dict[int, str] = {}
    if result:
        for entry in result.labels:
            if 0 <= entry.index < len(order) and entry.label.strip():
                labels[order[entry.index]] = entry.label.strip().strip('"')

    seen: set[str] = set()
    for label in order:
        text = labels.get(label, "")
        if not text or text.lower() in seen:
            text = _fallback_label(populated[label][0])
        seen.add(text.lower())
        labels[label] = text
    return labels


def _fallback_label(claim: str) -> str:
    words = [w for w in claim.split() if w.lower() not in _LABEL_STOPWORDS]
    return " ".join(words[:_FALLBACK_LABEL_WORDS]) or claim[:_FALLBACK_LABEL_CHARS]


async def cluster_corpus(corpus_id: str, session_id: str | None = None) -> None:
    config = extraction_config(session_id)
    corpus_uuid = uuid.UUID(corpus_id)

    points = await _scroll_points(corpus_id)
    if len(points) < _MIN_POINTS:
        return

    clusters = _assign_clusters(
        points, config.hdbscan_min_cluster_size, config.cluster_umap_components
    )
    if not clusters:
        return

    representative_ids = {
        label: _representative_claim_id(members) for label, members in clusters.items()
    }
    sample_ids = {
        label: _sample_claim_ids(members, representative_ids[label])
        for label, members in clusters.items()
    }

    async with get_session() as session:
        wanted = {claim_id for ids in sample_ids.values() for claim_id in ids}
        result = await session.execute(select(ClaimModel).where(ClaimModel.id.in_(wanted)))
        text_by_claim = {c.id: c.text for c in result.scalars().all()}

    backend = get_llm_backend(session_id)
    labels = await _label_clusters(
        backend,
        config.model,
        {
            label: [text_by_claim[cid] for cid in ids if cid in text_by_claim]
            for label, ids in sample_ids.items()
        },
    )

    async with get_session() as session:
        corpus_claim_ids = [uuid.UUID(p.id) for p in points]
        await session.execute(
            update(ClaimModel)
            .where(ClaimModel.id.in_(corpus_claim_ids))
            .values(topic_cluster_id=None)
        )
        await session.execute(
            delete(TopicClusterModel).where(TopicClusterModel.corpus_id == corpus_uuid)
        )

        for label, members in clusters.items():
            claim_ids = [uuid.UUID(point.id) for point, _ in members]
            cluster = TopicClusterModel(
                corpus_id=corpus_uuid,
                label=labels.get(label, "Unlabeled cluster"),
                representative_claim=text_by_claim.get(representative_ids[label], ""),
                argument_count=len(claim_ids),
            )
            session.add(cluster)
            await session.flush()
            await session.execute(
                update(ClaimModel)
                .where(ClaimModel.id.in_(claim_ids))
                .values(topic_cluster_id=cluster.id)
            )

        await session.commit()
