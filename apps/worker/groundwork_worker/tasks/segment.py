import asyncio
import uuid

from groundwork_shared.blocks import ParsedBlock
from groundwork_shared.enums import BlockKind, PipelineStage, SegmentKind
from groundwork_shared.models import DocumentBlockModel, DocumentModel, SegmentModel
from sqlalchemy import delete, select

from groundwork_worker._db import get_session
from groundwork_worker._qdrant import delete_document_components
from groundwork_worker.app import celery_app
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.nlp.segmenter import Segment, segment_blocks
from groundwork_worker.progress import RedisReporter, mark_stage


@celery_app.task(name="groundwork_worker.tasks.segment.segment_document", bind=True)
def segment_document(
    self, parse_result: dict, run_id: str, corpus_id: str, document_id: str
) -> dict:
    if parse_result.get("skipped"):
        return parse_result
    reporter = RedisReporter(run_id, document_id)
    reporter.start("segment", 1)
    count = asyncio.run(_segment_and_mark(run_id, document_id))
    reporter.finish(f"{count} segments")
    return {"document_id": document_id, "segments": count}


async def _segment_and_mark(run_id: str, document_id: str) -> int:
    await mark_stage(run_id, PipelineStage.SEGMENTING)
    metrics = RunMetrics(run_id)
    async with metrics.time("stage_ms.segment"):
        segments = await segment_stored_document(document_id, metrics)
    await metrics.flush()
    return len(segments)


async def load_blocks(document_id: str) -> list[ParsedBlock]:
    async with get_session() as session:
        result = await session.execute(
            select(DocumentBlockModel)
            .where(DocumentBlockModel.document_id == uuid.UUID(document_id))
            .order_by(DocumentBlockModel.ordinal)
        )
        return [
            ParsedBlock(
                ordinal=row.ordinal,
                kind=BlockKind(row.kind),
                text=row.text,
                section_path=row.section_path,
                page_no=row.page_no,
                char_start=row.char_start,
                char_end=row.char_end,
                self_ref=row.self_ref,
                table=row.table_data,
            )
            for row in result.scalars().all()
        ]


async def segment_stored_document(
    document_id: str, metrics: RunMetrics | None = None
) -> list[Segment]:
    blocks = await load_blocks(document_id)
    report = segment_blocks(blocks)
    await _store(document_id, report.segments)

    if metrics:
        metrics.count("segments.total", len(report.segments))
        metrics.count(
            "segments.evidence",
            sum(1 for segment in report.segments if segment.kind is not SegmentKind.PROSE),
        )
        metrics.count("blocks.skipped_boilerplate", report.skipped_boilerplate)
        metrics.count("blocks.skipped_short", report.skipped_short)
    return report.segments


async def _store(document_id: str, segments: list[Segment]) -> None:
    document_uuid = uuid.UUID(document_id)
    await delete_document_components(document_id)
    async with get_session() as session:
        await session.execute(delete(SegmentModel).where(SegmentModel.document_id == document_uuid))
        session.add_all(
            [
                SegmentModel(
                    document_id=document_uuid,
                    ordinal=segment.ordinal,
                    kind=str(segment.kind),
                    text=segment.text,
                    char_start=segment.char_start,
                    char_end=segment.char_end,
                    section_path=segment.section_path,
                    block_ids=segment.block_ordinals,
                )
                for segment in segments
            ]
        )
        result = await session.execute(
            select(DocumentModel).where(DocumentModel.id == document_uuid)
        )
        document = result.scalar_one_or_none()
        if document:
            document.sentence_count = len(segments)
        await session.commit()
