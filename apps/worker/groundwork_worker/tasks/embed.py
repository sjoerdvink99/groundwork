import asyncio
import uuid
from datetime import date
from typing import Any

from groundwork_shared.enums import PipelineStage
from groundwork_shared.models import ArgumentModel, PipelineRunModel
from openai import APIConnectionError, APITimeoutError, InternalServerError, RateLimitError
from qdrant_client.models import PointStruct
from sqlalchemy import select

from groundwork_worker._db import get_session
from groundwork_worker._qdrant import COMPONENTS_COLLECTION, get_qdrant_client
from groundwork_worker.app import celery_app
from groundwork_worker.config import get_config
from groundwork_worker.llm import embed_texts, get_embedding_client
from groundwork_worker.progress import (
    DOCUMENT_PHASE_WEIGHT,
    RedisReporter,
    mark_stage,
    publish_event,
)

COMPONENT_RELATIONSHIPS: tuple[tuple[str, str], ...] = (
    ("claim", "claims"),
    ("grounds", "grounds"),
    ("warrant", "warrants"),
    ("backing", "backings"),
    ("qualifier", "qualifiers"),
    ("rebuttal", "rebuttals"),
)

_FACETS: dict[str, tuple[str, ...]] = {
    "claim": ("claim_type", "topic_cluster_id"),
    "grounds": ("grounds_type", "is_grounded"),
    "warrant": ("warrant_type", "validation_status"),
    "backing": ("source",),
    "qualifier": ("strength",),
    "rebuttal": ("rebuttal_type", "addressed"),
}

_LOADED = [relationship for _, relationship in COMPONENT_RELATIONSHIPS] + ["document"]

UPSERT_BATCH_SIZE = 256


def _scalar(value: Any) -> Any:
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, date):
        return value.isoformat()
    return value


def _indexable(component_type: str, component: Any) -> bool:
    if not component.text or not component.text.strip():
        return False
    return not (component_type == "warrant" and component.validation_status == "rejected")


def _component_payload(
    component_type: str, component: Any, argument: ArgumentModel, corpus_id: str
) -> dict[str, Any]:
    document = getattr(argument, "document", None)
    payload: dict[str, Any] = {
        "corpus_id": corpus_id,
        "document_id": str(argument.document_id),
        "argument_id": str(argument.id),
        "component_id": str(component.id),
        "component_type": component_type,
        "publication_year": document.year if document else None,
        "valid_from": _scalar(getattr(component, "valid_from", None)),
        "valid_until": _scalar(getattr(component, "valid_until", None)),
        "word_count": len(component.text.split()),
    }
    for field in _FACETS[component_type]:
        payload[field] = _scalar(getattr(component, field, None))
    return payload


@celery_app.task(
    name="groundwork_worker.tasks.embed.embed_arguments",
    bind=True,
    autoretry_for=(RateLimitError, APIConnectionError, APITimeoutError, InternalServerError),
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def embed_arguments(
    self, ground_result: dict, run_id: str, corpus_id: str, document_id: str
) -> dict:
    argument_ids = ground_result.get("argument_ids", [])
    reporter = RedisReporter(run_id, document_id)
    reporter.start("embed", 1)
    asyncio.run(_embed_and_mark(run_id, corpus_id, argument_ids))
    reporter.finish(f"{len(argument_ids)} arguments")
    return {"document_id": document_id, "argument_ids": argument_ids}


async def _embed_and_mark(run_id: str, corpus_id: str, argument_ids: list[str]) -> None:
    await mark_stage(run_id, PipelineStage.EMBEDDING)
    await embed_document(argument_ids, corpus_id, run_id)


async def embed_document(argument_ids: list[str], corpus_id: str, run_id: str) -> None:
    client = get_embedding_client()
    config = get_config()
    qdrant = get_qdrant_client()

    async with get_session() as session:
        components: list[tuple[str, Any, ArgumentModel]] = []
        for arg_id in argument_ids:
            result = await session.execute(
                select(ArgumentModel).where(ArgumentModel.id == uuid.UUID(arg_id))
            )
            arg = result.scalar_one_or_none()
            if not arg:
                continue
            await session.refresh(arg, _LOADED)
            for component_type, relationship in COMPONENT_RELATIONSHIPS:
                components.extend(
                    (component_type, component, arg)
                    for component in getattr(arg, relationship)
                    if _indexable(component_type, component)
                )

        if not components:
            await _update_progress(run_id)
            return

        vectors = await embed_texts(
            client, config.embedding_model, [c.text for _, c, _ in components]
        )
        points = [
            PointStruct(
                id=str(component.id),
                vector=vector,
                payload=_component_payload(component_type, component, arg, corpus_id),
            )
            for (component_type, component, arg), vector in zip(components, vectors)
        ]
        for start in range(0, len(points), UPSERT_BATCH_SIZE):
            await qdrant.upsert(
                collection_name=COMPONENTS_COLLECTION,
                points=points[start : start + UPSERT_BATCH_SIZE],
            )

    await _update_progress(run_id)


async def _update_progress(run_id: str) -> None:
    processed = 0
    total = 1
    progress = 0.0
    async with get_session() as session:
        async with session.begin():
            result = await session.execute(
                select(PipelineRunModel)
                .where(PipelineRunModel.id == uuid.UUID(run_id))
                .with_for_update()
            )
            run = result.scalar_one_or_none()
            if not run:
                return
            run.processed_documents = (run.processed_documents or 0) + 1
            processed = run.processed_documents
            total = max(run.total_documents or 1, 1)
            progress = (processed / total) * DOCUMENT_PHASE_WEIGHT
            run.progress = max(run.progress or 0.0, progress)

    publish_event(
        run_id,
        {
            "event": "documents_processed",
            "stage": str(PipelineStage.EMBEDDING),
            "processed": processed,
            "total": total,
            "progress": progress,
        },
    )
