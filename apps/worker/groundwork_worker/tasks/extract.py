import asyncio

from groundwork_shared.enums import (
    PipelineStage,
    SegmentKind,
)
from groundwork_shared.llm import RETRYABLE_MODEL_ERRORS

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.config import get_config
from groundwork_worker.corpus import load_corpus_context
from groundwork_worker.extraction.document import (
    StoredArgument,
    load_blocks,
    load_document_year,
    load_segments,
    table_of,
)
from groundwork_worker.extraction.passages import extract_prose
from groundwork_worker.extraction.storage import store_extraction
from groundwork_worker.extraction.table_evidence import attach_table, extract_table_argument
from groundwork_worker.llm import extraction_model, gather_bounded, reasoning_model
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.progress import RedisReporter, mark_stage
from groundwork_worker.prompts.context import document_opening
from groundwork_worker.reporting import SilentReporter, StageReporter
from groundwork_worker.tables import resolve_references


@celery_app.task(
    name="groundwork_worker.tasks.extract.extract_arguments",
    bind=True,
    autoretry_for=RETRYABLE_MODEL_ERRORS,
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def extract_arguments(
    self,
    segment_result: dict,
    run_id: str,
    corpus_id: str,
    document_id: str,
    session_id: str | None = None,
) -> dict:
    if segment_result.get("skipped"):
        return segment_result
    argument_ids = asyncio.run(_extract_and_mark(run_id, corpus_id, document_id, session_id))
    return {"document_id": document_id, "argument_ids": argument_ids}


async def _extract_and_mark(
    run_id: str,
    corpus_id: str,
    document_id: str,
    session_id: str | None,
) -> list[str]:
    await mark_stage(run_id, PipelineStage.EXTRACTING)
    metrics = RunMetrics(run_id)
    async with metrics.stage("extract"):
        argument_ids = await extract_document(
            corpus_id,
            document_id,
            reporter=RedisReporter(run_id, document_id),
            session_id=session_id,
            metrics=metrics,
        )
    await metrics.flush()
    return argument_ids


async def extract_document(
    corpus_id: str,
    document_id: str,
    reporter: StageReporter | None = None,
    session_id: str | None = None,
    metrics: RunMetrics | None = None,
) -> list[str]:
    model = extraction_model(session_id)
    reasoning = reasoning_model(session_id)
    config = get_config()
    progress = reporter or SilentReporter()
    counter = metrics or RunMetrics(None)

    async with get_session() as session:
        corpus_context = await load_corpus_context(session, corpus_id)

    segments = await load_segments(document_id)
    blocks = await load_blocks(document_id)
    document_year = await load_document_year(document_id)
    if not segments:
        progress.start("extract", 0)
        progress.finish("no segments")
        return []

    opening = document_opening([block.text for block in blocks])
    by_ordinal = {block.ordinal: block for block in blocks}
    captions = {
        segment.ordinal: table.caption
        for segment in segments
        if segment.kind is not SegmentKind.PROSE and (table := table_of(segment, by_ordinal))
    }
    links = resolve_references(segments, captions)

    prose = [segment for segment in segments if segment.kind is SegmentKind.PROSE]
    evidence = [segment for segment in segments if segment.kind is not SegmentKind.PROSE]

    progress.start("extract", len(prose) + len(evidence))
    stored: dict[int, list[StoredArgument]] = {}

    extractions = await gather_bounded(
        prose,
        config.extract_concurrency,
        lambda segment: extract_prose(
            model,
            reasoning,
            config.max_arguments_per_segment,
            segment,
            segments,
            corpus_context,
            counter,
            opening,
        ),
        on_result=lambda segment, _: progress.advance(segment.text[:80]),
    )

    for extraction in extractions:
        results = await store_extraction(
            corpus_id, document_id, extraction, blocks, document_year, counter
        )
        if results:
            stored[extraction.segment.ordinal] = results

    for segment in evidence:
        table = table_of(segment, by_ordinal)
        if table is None:
            progress.advance("no table data")
            continue
        candidates = [
            item for ordinal in links.get(segment.ordinal, []) for item in stored.get(ordinal, [])
        ]
        if candidates:
            attached = await attach_table(
                model, config.extract_concurrency, segment, table, candidates, by_ordinal, counter
            )
            counter.count("tables.referenced", 1)
            if attached:
                progress.advance(f"table attached to {attached} claims")
                continue
        native = await extract_table_argument(
            model, segment, table, by_ordinal, corpus_context, counter, opening
        )
        if native:
            results = await store_extraction(
                corpus_id, document_id, native, blocks, document_year, counter
            )
            if results:
                stored[segment.ordinal] = results
                counter.count("tables.native_arguments", len(results))
        progress.advance("table")

    argument_ids = [str(item.argument_id) for items in stored.values() for item in items]
    counter.count("arguments.total", len(argument_ids))
    progress.finish(f"{len(argument_ids)} arguments")
    return argument_ids
