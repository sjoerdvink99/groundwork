import asyncio
import uuid

from groundwork_shared.components import (
    ComponentModel,
    components_of,
    index_payload,
    is_indexable,
)
from groundwork_shared.enums import PipelineStage
from groundwork_shared.grammar import NodeKind
from groundwork_shared.llm import RETRYABLE_MODEL_ERRORS
from groundwork_shared.models import ArgumentModel, PipelineRunModel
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

_LOADED = [
    "claims",
    "grounds",
    "warrants",
    "backings",
    "qualifiers",
    "rebuttals",
    "document",
]

UPSERT_BATCH_SIZE = 256


@celery_app.task(
    name="groundwork_worker.tasks.embed.embed_arguments",
    bind=True,
    autoretry_for=RETRYABLE_MODEL_ERRORS,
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
    asyncio.run(_embed_and_mark(run_id, argument_ids))
    reporter.finish(f"{len(argument_ids)} arguments")
    return {"document_id": document_id, "argument_ids": argument_ids}


async def _embed_and_mark(run_id: str, argument_ids: list[str]) -> None:
    await mark_stage(run_id, PipelineStage.EMBEDDING)
    await embed_document(argument_ids, run_id)


async def embed_document(argument_ids: list[str], run_id: str) -> None:
    client = get_embedding_client()
    config = get_config()
    qdrant = get_qdrant_client()

    async with get_session() as session:
        components: list[tuple[NodeKind, ComponentModel, ArgumentModel]] = []
        for arg_id in argument_ids:
            result = await session.execute(
                select(ArgumentModel).where(ArgumentModel.id == uuid.UUID(arg_id))
            )
            arg = result.scalar_one_or_none()
            if not arg:
                continue
            await session.refresh(arg, _LOADED)
            components.extend(
                (kind, component, arg)
                for kind, component in components_of(arg)
                if is_indexable(component)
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
                payload=index_payload(kind, component, arg, arg.document.year),
            )
            for (kind, component, arg), vector in zip(components, vectors)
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
