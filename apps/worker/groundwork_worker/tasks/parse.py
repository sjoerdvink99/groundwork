import asyncio
import uuid
from datetime import date

from groundwork_shared.blocks import ParsedDocument
from groundwork_shared.enums import PipelineStage
from groundwork_shared.measure import infer_publication_year, measure_document
from groundwork_shared.models import DocumentBlockModel, DocumentModel
from sqlalchemy import delete, select

from groundwork_worker._db import get_session
from groundwork_worker._storage import MINIO_BUCKET, get_s3_client
from groundwork_worker.app import celery_app
from groundwork_worker.docling_parse import parse_bytes
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.progress import RedisReporter, mark_stage


@celery_app.task(
    name="groundwork_worker.tasks.parse.parse_document",
    bind=True,
    autoretry_for=(ConnectionError, TimeoutError),
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def parse_document(self, run_id: str, corpus_id: str, document_id: str) -> dict:
    reporter = RedisReporter(run_id, document_id)
    reporter.start("parse", 1)
    blocks = asyncio.run(_parse_and_mark(run_id, document_id))
    if blocks is None:
        reporter.finish("removed before processing")
        return {"document_id": document_id, "skipped": True}
    reporter.finish(f"{blocks} blocks")
    return {"document_id": document_id, "blocks": blocks}


async def _parse_and_mark(run_id: str, document_id: str) -> int | None:
    await mark_stage(run_id, PipelineStage.PARSING)
    if not await document_exists(document_id):
        return None
    metrics = RunMetrics(run_id)
    async with metrics.time("stage_ms.parse"):
        parsed = await parse_stored_document(document_id, metrics)
    await metrics.flush()
    return len(parsed.blocks)


async def document_exists(document_id: str) -> bool:
    async with get_session() as session:
        result = await session.execute(
            select(DocumentModel.id).where(DocumentModel.id == uuid.UUID(document_id))
        )
        return result.scalar_one_or_none() is not None


async def parse_stored_document(
    document_id: str, metrics: RunMetrics | None = None
) -> ParsedDocument:
    async with get_session() as session:
        result = await session.execute(
            select(DocumentModel).where(DocumentModel.id == uuid.UUID(document_id))
        )
        document = result.scalar_one_or_none()
        if not document:
            raise ValueError(f"Document {document_id} not found")
        storage_key, filename = document.storage_key, document.filename

    content = await asyncio.to_thread(_fetch, storage_key)
    parsed = await asyncio.to_thread(parse_bytes, filename, content)
    if not parsed.text.strip():
        raise ValueError(f"Document {document_id} produced empty text after parsing")

    measure = await asyncio.to_thread(measure_document, filename, content)
    year = infer_publication_year(filename, parsed.text, {}) or measure.year

    await _store(document_id, parsed, year, measure.publication_date)
    if metrics:
        metrics.count("blocks.total", len(parsed.blocks))
        metrics.count("blocks.tables", sum(1 for block in parsed.blocks if block.table))
        metrics.count("documents.pages", parsed.page_count)
    return parsed


def _fetch(storage_key: str) -> bytes:
    s3 = get_s3_client()
    return s3.get_object(Bucket=MINIO_BUCKET, Key=storage_key)["Body"].read()


async def _store(
    document_id: str,
    parsed: ParsedDocument,
    year: int | None,
    publication_date: date | None,
) -> None:
    document_uuid = uuid.UUID(document_id)
    async with get_session() as session:
        await session.execute(
            delete(DocumentBlockModel).where(DocumentBlockModel.document_id == document_uuid)
        )
        session.add_all(
            [
                DocumentBlockModel(
                    document_id=document_uuid,
                    ordinal=block.ordinal,
                    kind=str(block.kind),
                    text=block.text,
                    section_path=block.section_path,
                    page_no=block.page_no,
                    bbox=block.bbox.model_dump() if block.bbox else None,
                    char_start=block.char_start,
                    char_end=block.char_end,
                    self_ref=block.self_ref,
                    table_data=block.table.model_dump() if block.table else None,
                )
                for block in parsed.blocks
            ]
        )

        result = await session.execute(
            select(DocumentModel).where(DocumentModel.id == document_uuid)
        )
        document = result.scalar_one_or_none()
        if document:
            document.char_count = len(parsed.text)
            document.page_count = parsed.page_count
            if parsed.title and not document.title:
                document.title = parsed.title
            if year and document.year is None:
                document.year = year
                if publication_date and document.publication_date is None:
                    document.publication_date = publication_date
        await session.commit()
