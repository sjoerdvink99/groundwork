import asyncio
import hashlib
import logging
import uuid
from dataclasses import dataclass, field
from datetime import date

from groundwork_shared.blocks import TableData
from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import (
    ExtractionMethod,
    GroundsType,
    PipelineStage,
    QualifierStrength,
    RebuttalAddressed,
    RebuttalType,
    RelationSource,
    SegmentKind,
)
from groundwork_shared.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    DocumentBlockModel,
    DocumentModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    SegmentModel,
    WarrantModel,
)
from openai import APIConnectionError, APITimeoutError, InternalServerError, RateLimitError
from sqlalchemy import select

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.config import PipelineConfig
from groundwork_worker.corpus import load_corpus_context
from groundwork_worker.llm import (
    LlmBackend,
    extraction_config,
    gather_bounded,
    get_llm_backend,
    structured_completion,
)
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.progress import RedisReporter, mark_stage
from groundwork_worker.prompts.community_summary import build_implicit_warrant_prompt
from groundwork_worker.prompts.extraction import build_extraction_prompt
from groundwork_worker.prompts.schemas import (
    ArgumentOutput,
    BackingOutput,
    ImplicitWarrantOutput,
    TableReadingOutput,
    TemporalScopeOutput,
    ToulminExtractionOutput,
    WarrantOutput,
)
from groundwork_worker.prompts.tables import (
    build_table_extraction_prompt,
    build_table_reading_prompt,
)
from groundwork_worker.quotes import locate
from groundwork_worker.reporting import SilentReporter, StageReporter
from groundwork_worker.tables import resolve_references

logger = logging.getLogger(__name__)

_HEDGE_LEXEMES = frozenset(
    {
        "may ",
        "might ",
        "could ",
        "suggest",
        "appear",
        "indicate",
        "possible",
        "likely",
        "presumably",
        "perhaps",
        "seem",
        "tentative",
    }
)

_WARRANT_AGREE_THRESHOLD = 0.5
_WARRANT_SAMPLES = 3
_ENHANCE_CONTEXT_RADIUS = 2
_THIN_REASONING_WORDS = 15
_MIN_CLAIM_WORDS = 5
_SURROUNDING_BLOCKS = 1
_MAX_TABLE_ADJUDICATIONS = 3


@dataclass
class _Segment:
    id: uuid.UUID
    ordinal: int
    kind: SegmentKind
    text: str
    char_start: int
    char_end: int
    section_path: list[str]
    block_ids: list[int]


@dataclass
class _Block:
    id: uuid.UUID
    ordinal: int
    text: str
    char_start: int
    char_end: int
    section_path: list[str]
    table: TableData | None


@dataclass
class _Anchor:
    quote: str | None = None
    start: int | None = None
    end: int | None = None
    block_id: uuid.UUID | None = None


@dataclass
class _Stored:
    argument_id: uuid.UUID
    claim_text: str


@dataclass
class _Extraction:
    segment: _Segment
    output: ToulminExtractionOutput | None
    warrants: dict[int, WarrantOutput | ImplicitWarrantOutput | None] = field(default_factory=dict)


@celery_app.task(
    name="groundwork_worker.tasks.extract.extract_arguments",
    bind=True,
    autoretry_for=(RateLimitError, APIConnectionError, APITimeoutError, InternalServerError),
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
    async with metrics.time("stage_ms.extract"):
        argument_ids = await extract_document(
            corpus_id,
            document_id,
            reporter=RedisReporter(run_id, document_id),
            session_id=session_id,
            metrics=metrics,
        )
    await metrics.flush()
    return argument_ids


async def load_segments(document_id: str) -> list[_Segment]:
    async with get_session() as session:
        result = await session.execute(
            select(SegmentModel)
            .where(SegmentModel.document_id == uuid.UUID(document_id))
            .order_by(SegmentModel.ordinal)
        )
        return [
            _Segment(
                id=row.id,
                ordinal=row.ordinal,
                kind=SegmentKind(row.kind),
                text=row.text,
                char_start=row.char_start,
                char_end=row.char_end,
                section_path=row.section_path,
                block_ids=row.block_ids,
            )
            for row in result.scalars().all()
        ]


async def load_blocks(document_id: str) -> list[_Block]:
    async with get_session() as session:
        result = await session.execute(
            select(DocumentBlockModel)
            .where(DocumentBlockModel.document_id == uuid.UUID(document_id))
            .order_by(DocumentBlockModel.ordinal)
        )
        return [
            _Block(
                id=row.id,
                ordinal=row.ordinal,
                text=row.text,
                char_start=row.char_start,
                char_end=row.char_end,
                section_path=row.section_path,
                table=TableData.model_validate(row.table_data) if row.table_data else None,
            )
            for row in result.scalars().all()
        ]


async def _load_document_year(document_id: str) -> int | None:
    async with get_session() as session:
        result = await session.execute(
            select(DocumentModel.year).where(DocumentModel.id == uuid.UUID(document_id))
        )
        return result.scalar_one_or_none()


def _block_at(blocks: list[_Block], position: int) -> uuid.UUID | None:
    for block in blocks:
        if block.char_start <= position < block.char_end:
            return block.id
    return None


def _anchor_quote(
    segment: _Segment, blocks: list[_Block], quote: str | None
) -> tuple[_Anchor, bool]:
    if not quote or not quote.strip():
        return _Anchor(), False
    found = locate(segment.text, quote)
    if found is None:
        return _Anchor(), True
    start = segment.char_start + found[0]
    end = segment.char_start + found[1]
    return _Anchor(
        quote=segment.text[found[0] : found[1]],
        start=start,
        end=end,
        block_id=_block_at(blocks, start),
    ), False


def _claim_key(claim_text: str) -> str:
    return hashlib.sha256(" ".join(claim_text.lower().split()).encode()).hexdigest()[:32]


def _is_valid_argument(argument: ArgumentOutput, segment_text: str) -> bool:
    claim_text = argument.claim.text.strip()
    if len(claim_text.split()) < _MIN_CLAIM_WORDS:
        return False
    return claim_text != segment_text.strip()


def _apply_semantic_corrections(argument: ArgumentOutput) -> ArgumentOutput:
    qualifier = argument.qualifier
    if (
        qualifier
        and qualifier.strength == QualifierStrength.STRONG
        and any(hedge in argument.claim.text.lower() for hedge in _HEDGE_LEXEMES)
    ):
        qualifier.strength = QualifierStrength.MODERATE
    return argument


def _year_to_date_start(year: int | None) -> date | None:
    return date(year, 1, 1) if year is not None else None


def _year_to_date_end(year: int | None) -> date | None:
    return date(year, 12, 31) if year is not None else None


def _backing_source(backing: BackingOutput, document_year: int | None) -> RelationSource:
    if backing.source_ref and backing.source_ref.strip():
        return RelationSource.EXTERNAL
    if backing.source_year and document_year and backing.source_year < document_year:
        return RelationSource.EXTERNAL
    return RelationSource.SAME_DOC


def _rebuttal_targets(
    rebuttal_type: RebuttalType,
    claim_id: uuid.UUID,
    warrant_id: uuid.UUID | None,
) -> tuple[uuid.UUID | None, uuid.UUID | None]:
    if rebuttal_type == RebuttalType.UNDERCUTTING:
        return None, warrant_id
    return claim_id, None


async def extract_document(
    corpus_id: str,
    document_id: str,
    reporter: StageReporter | None = None,
    session_id: str | None = None,
    metrics: RunMetrics | None = None,
) -> list[str]:
    backend = get_llm_backend(session_id)
    config = extraction_config(session_id)
    progress = reporter or SilentReporter()
    counter = metrics or RunMetrics(None)

    async with get_session() as session:
        corpus_context = await load_corpus_context(session, corpus_id)

    segments = await load_segments(document_id)
    blocks = await load_blocks(document_id)
    document_year = await _load_document_year(document_id)
    if not segments:
        progress.start("extract", 0)
        progress.finish("no segments")
        return []

    by_ordinal = {block.ordinal: block for block in blocks}
    captions = {
        segment.ordinal: _table_of(segment, by_ordinal).caption
        for segment in segments
        if segment.kind is not SegmentKind.PROSE and _table_of(segment, by_ordinal)
    }
    links = resolve_references(segments, captions)

    prose = [segment for segment in segments if segment.kind is SegmentKind.PROSE]
    evidence = [segment for segment in segments if segment.kind is not SegmentKind.PROSE]

    progress.start("extract", len(prose) + len(evidence))
    stored: dict[int, list[_Stored]] = {}

    extractions = await gather_bounded(
        prose,
        config.extract_concurrency,
        lambda segment: _extract_prose(backend, config, segment, segments, corpus_context, counter),
        on_result=lambda segment, _: progress.advance(segment.text[:80]),
    )

    for extraction in extractions:
        results = await _store_extraction(
            corpus_id, document_id, extraction, blocks, document_year, config, counter
        )
        if results:
            stored[extraction.segment.ordinal] = results

    for segment in evidence:
        table = _table_of(segment, by_ordinal)
        if table is None:
            progress.advance("no table data")
            continue
        candidates = [
            item for ordinal in links.get(segment.ordinal, []) for item in stored.get(ordinal, [])
        ]
        if candidates:
            attached = await _attach_table(
                backend, config, segment, table, candidates, by_ordinal, counter
            )
            counter.count("tables.referenced", 1)
            if attached:
                progress.advance(f"table attached to {attached} claims")
                continue
        native = await _extract_table_native(
            backend, config, segment, table, by_ordinal, corpus_context, counter
        )
        if native:
            results = await _store_extraction(
                corpus_id, document_id, native, blocks, document_year, config, counter
            )
            if results:
                stored[segment.ordinal] = results
                counter.count("tables.native_arguments", len(results))
        progress.advance("table")

    argument_ids = [str(item.argument_id) for items in stored.values() for item in items]
    counter.count("arguments.total", len(argument_ids))
    progress.finish(f"{len(argument_ids)} arguments")
    return argument_ids


def _table_of(segment: _Segment, by_ordinal: dict[int, _Block]) -> TableData | None:
    for ordinal in segment.block_ids:
        block = by_ordinal.get(ordinal)
        if block and block.table:
            return block.table
    return None


def _block_of(segment: _Segment, by_ordinal: dict[int, _Block]) -> _Block | None:
    for ordinal in segment.block_ids:
        block = by_ordinal.get(ordinal)
        if block:
            return block
    return None


async def _extract_prose(
    backend: LlmBackend,
    config: PipelineConfig,
    segment: _Segment,
    segments: list[_Segment],
    corpus_context: CorpusContext | None,
    metrics: RunMetrics,
) -> _Extraction:
    prompt = build_extraction_prompt(segment.text, corpus_context, segment.section_path)
    output = await structured_completion(
        backend,
        config.model,
        [
            {"role": "system", "content": prompt["system"]},
            {"role": "user", "content": prompt["user"]},
        ],
        ToulminExtractionOutput,
    )
    metrics.count("llm.extract_calls", 1)
    if output is None:
        metrics.count("llm.extract_failures", 1)
        return _Extraction(segment=segment, output=None)

    metrics.count(f"passages.{output.passage_kind}", 1)
    output.arguments = [
        _apply_semantic_corrections(argument)
        for argument in output.arguments[: config.max_arguments_per_segment]
        if _is_valid_argument(argument, segment.text)
    ]
    if not output.arguments:
        return _Extraction(segment=segment, output=output)

    extraction = _Extraction(segment=segment, output=output)
    for index, argument in enumerate(output.arguments):
        extraction.warrants[index] = await _resolve_warrant(
            backend, config, argument, segment, segments, corpus_context, metrics
        )
    return extraction


async def _resolve_warrant(
    backend: LlmBackend,
    config: PipelineConfig,
    argument: ArgumentOutput,
    segment: _Segment,
    segments: list[_Segment],
    corpus_context: CorpusContext | None,
    metrics: RunMetrics,
) -> WarrantOutput | ImplicitWarrantOutput | None:
    warrant = argument.warrant
    if warrant is None:
        return None
    thin = len(warrant.reasoning_trace.split()) < _THIN_REASONING_WORDS
    if warrant.extraction_method != ExtractionMethod.INFERRED or not thin or not argument.grounds:
        return warrant

    index = next((i for i, other in enumerate(segments) if other.ordinal == segment.ordinal), 0)
    start = max(0, index - _ENHANCE_CONTEXT_RADIUS)
    end = min(len(segments), index + _ENHANCE_CONTEXT_RADIUS + 1)
    context_segments = [segments[j].text for j in range(start, end) if j != index]

    enhanced = await _enhance_with_consistency(
        backend=backend,
        model=config.reasoning_model,
        claim=argument.claim.text,
        claim_type=str(argument.claim.claim_type),
        grounds=[item.text for item in argument.grounds],
        context_segments=context_segments,
        corpus_context=corpus_context,
        metrics=metrics,
    )
    if enhanced:
        metrics.count("warrants.enhanced", 1)
    return enhanced or warrant


async def _attach_table(
    backend: LlmBackend,
    config: PipelineConfig,
    segment: _Segment,
    table: TableData,
    candidates: list[_Stored],
    by_ordinal: dict[int, _Block],
    metrics: RunMetrics,
) -> int:
    block = _block_of(segment, by_ordinal)
    readings = await gather_bounded(
        candidates[:_MAX_TABLE_ADJUDICATIONS],
        config.extract_concurrency,
        lambda candidate: _read_table(backend, config, candidate.claim_text, table, metrics),
    )
    attached = 0
    async with get_session() as session:
        for candidate, reading in zip(candidates, readings, strict=False):
            if reading is None or not reading.bears_on_claim or not reading.reading.strip():
                continue
            session.add(
                GroundsModel(
                    argument_id=candidate.argument_id,
                    text=reading.reading.strip(),
                    grounds_type=str(GroundsType.TABULAR),
                    quote=table.markdown,
                    quote_start=segment.char_start,
                    quote_end=segment.char_end,
                    block_id=block.id if block else None,
                    table_data=table.model_dump(),
                )
            )
            attached += 1
        if attached:
            await session.commit()
    metrics.count("tables.attached_grounds", attached)
    return attached


async def _read_table(
    backend: LlmBackend,
    config: PipelineConfig,
    claim: str,
    table: TableData,
    metrics: RunMetrics,
) -> TableReadingOutput | None:
    prompt = build_table_reading_prompt(claim, table.markdown, table.caption, table.footnotes)
    metrics.count("llm.table_reading_calls", 1)
    return await structured_completion(
        backend,
        config.model,
        [
            {"role": "system", "content": prompt["system"]},
            {"role": "user", "content": prompt["user"]},
        ],
        TableReadingOutput,
    )


async def _extract_table_native(
    backend: LlmBackend,
    config: PipelineConfig,
    segment: _Segment,
    table: TableData,
    by_ordinal: dict[int, _Block],
    corpus_context: CorpusContext | None,
    metrics: RunMetrics,
) -> _Extraction | None:
    block = _block_of(segment, by_ordinal)
    surrounding = _surrounding_prose(block, by_ordinal) if block else []
    prompt = build_table_extraction_prompt(
        table.markdown,
        table.caption,
        table.footnotes,
        segment.section_path,
        surrounding,
        corpus_context,
    )
    output = await structured_completion(
        backend,
        config.model,
        [
            {"role": "system", "content": prompt["system"]},
            {"role": "user", "content": prompt["user"]},
        ],
        ToulminExtractionOutput,
    )
    metrics.count("llm.table_extract_calls", 1)
    if output is None or not output.arguments:
        return None

    output.arguments = output.arguments[:1]
    for argument in output.arguments:
        for grounds in argument.grounds:
            grounds.grounds_type = GroundsType.TABULAR
    return _Extraction(segment=segment, output=output)


def _surrounding_prose(block: _Block, by_ordinal: dict[int, _Block]) -> list[str]:
    neighbours: list[str] = []
    for offset in range(-_SURROUNDING_BLOCKS, _SURROUNDING_BLOCKS + 1):
        if offset == 0:
            continue
        neighbour = by_ordinal.get(block.ordinal + offset)
        if neighbour and neighbour.table is None:
            neighbours.append(neighbour.text)
    return neighbours


async def _store_extraction(
    corpus_id: str,
    document_id: str,
    extraction: _Extraction,
    blocks: list[_Block],
    document_year: int | None,
    config: PipelineConfig,
    metrics: RunMetrics,
) -> list[_Stored]:
    output = extraction.output
    if output is None or not output.arguments:
        return []

    segment = extraction.segment
    scope: TemporalScopeOutput | None = output.temporal_scope
    is_table = segment.kind is not SegmentKind.PROSE
    table_block = next(
        (block for block in blocks if block.ordinal in segment.block_ids and block.table), None
    )
    stored: list[_Stored] = []

    def anchor(quote: str | None, force_table: bool = False) -> _Anchor:
        if force_table and table_block:
            metrics.count("quotes.tabular", 1)
            return _Anchor(
                quote=quote,
                start=segment.char_start,
                end=segment.char_end,
                block_id=table_block.id,
            )
        found, missed = _anchor_quote(segment, blocks, quote)
        if missed:
            metrics.count("quotes.unlocatable", 1)
            logger.debug("quote_not_located", extra={"segment": str(segment.id)})
        elif found.quote:
            metrics.count("quotes.located", 1)
        else:
            metrics.count("quotes.absent", 1)
        return found

    async with get_session() as session:
        existing = await session.execute(
            select(ArgumentModel.claim_key).where(ArgumentModel.segment_id == segment.id)
        )
        seen = set(existing.scalars().all())

        for index, argument in enumerate(output.arguments):
            key = _claim_key(argument.claim.text)
            if key in seen:
                continue
            seen.add(key)

            record = ArgumentModel(
                document_id=uuid.UUID(document_id),
                corpus_id=uuid.UUID(corpus_id),
                segment_id=segment.id,
                claim_key=key,
            )
            session.add(record)
            await session.flush()

            claim_anchor = anchor(argument.claim.quote, is_table)
            claim = ClaimModel(
                argument_id=record.id,
                text=argument.claim.text,
                claim_type=str(argument.claim.claim_type),
                quote=claim_anchor.quote,
                quote_start=claim_anchor.start,
                quote_end=claim_anchor.end,
                block_id=claim_anchor.block_id,
                valid_from=_year_to_date_start(scope.claim_valid_from_year if scope else None)
                or _year_to_date_start(document_year),
                valid_until=_year_to_date_end(scope.claim_valid_until_year if scope else None),
            )
            session.add(claim)

            if argument.qualifier:
                qualifier_anchor = anchor(argument.qualifier.quote)
                session.add(
                    QualifierModel(
                        argument_id=record.id,
                        text=argument.qualifier.text,
                        strength=str(argument.qualifier.strength),
                        quote=qualifier_anchor.quote,
                        quote_start=qualifier_anchor.start,
                        quote_end=qualifier_anchor.end,
                        block_id=qualifier_anchor.block_id,
                    )
                )

            for grounds in argument.grounds:
                tabular = grounds.grounds_type == GroundsType.TABULAR
                grounds_anchor = anchor(grounds.quote, tabular)
                session.add(
                    GroundsModel(
                        argument_id=record.id,
                        text=grounds.text,
                        grounds_type=str(grounds.grounds_type),
                        quote=grounds_anchor.quote,
                        quote_start=grounds_anchor.start,
                        quote_end=grounds_anchor.end,
                        block_id=grounds_anchor.block_id,
                        table_data=table_block.table.model_dump()
                        if tabular and table_block and table_block.table
                        else None,
                        valid_from=_year_to_date_start(grounds.source_year)
                        or _year_to_date_start(document_year),
                    )
                )
                metrics.count(f"grounds.{grounds.grounds_type}", 1)

            warrant_source = extraction.warrants.get(index) or argument.warrant
            warrant: WarrantModel | None = None
            if warrant_source:
                inferred = isinstance(warrant_source, ImplicitWarrantOutput)
                method = (
                    ExtractionMethod.INFERRED
                    if inferred
                    else (
                        argument.warrant.extraction_method
                        if argument.warrant
                        else ExtractionMethod.INFERRED
                    )
                )
                warrant_anchor = (
                    _Anchor()
                    if inferred or method == ExtractionMethod.INFERRED
                    else anchor(getattr(warrant_source, "quote", None))
                )
                warrant = WarrantModel(
                    argument_id=record.id,
                    text=warrant_source.text,
                    warrant_type=str(warrant_source.warrant_type),
                    reasoning_trace=warrant_source.reasoning_trace,
                    extraction_method=str(method),
                    quote=warrant_anchor.quote,
                    quote_start=warrant_anchor.start,
                    quote_end=warrant_anchor.end,
                    block_id=warrant_anchor.block_id,
                    valid_from=_year_to_date_start(scope.warrant_valid_from_year if scope else None)
                    or _year_to_date_start(document_year),
                    valid_until=_year_to_date_end(
                        scope.warrant_valid_until_year if scope else None
                    ),
                    temporal_scope_text=scope.temporal_scope_text if scope else None,
                )
                session.add(warrant)
                metrics.count(f"warrants.{method}", 1)

            await session.flush()

            for backing in argument.backings:
                backing_anchor = anchor(backing.quote)
                session.add(
                    BackingModel(
                        argument_id=record.id,
                        warrant_id=warrant.id if warrant else None,
                        text=backing.text,
                        source=str(_backing_source(backing, document_year)),
                        source_ref=backing.source_ref,
                        quote=backing_anchor.quote,
                        quote_start=backing_anchor.start,
                        quote_end=backing_anchor.end,
                        block_id=backing_anchor.block_id,
                        valid_from=_year_to_date_start(backing.source_year)
                        or _year_to_date_start(document_year),
                    )
                )

            for rebuttal in argument.rebuttals:
                rebuttal_anchor = anchor(rebuttal.quote)
                target_claim_id, target_warrant_id = _rebuttal_targets(
                    rebuttal.rebuttal_type, claim.id, warrant.id if warrant else None
                )
                session.add(
                    RebuttalModel(
                        argument_id=record.id,
                        text=rebuttal.text,
                        rebuttal_type=str(rebuttal.rebuttal_type),
                        addressed=str(
                            RebuttalAddressed.YES
                            if rebuttal.addressed_in_text
                            else RebuttalAddressed.NO
                        ),
                        introduced_at=_year_to_date_start(document_year),
                        target_claim_id=target_claim_id,
                        target_warrant_id=target_warrant_id,
                        quote=rebuttal_anchor.quote,
                        quote_start=rebuttal_anchor.start,
                        quote_end=rebuttal_anchor.end,
                        block_id=rebuttal_anchor.block_id,
                    )
                )

            stored.append(_Stored(argument_id=record.id, claim_text=argument.claim.text))

        if stored:
            await session.execute(
                SegmentModel.__table__.update()
                .where(SegmentModel.id == segment.id)
                .values(passage_kind=str(output.passage_kind))
            )
        await session.commit()

    return stored


def _word_overlap(a: str, b: str) -> float:
    words_a = set(a.lower().split())
    words_b = set(b.lower().split())
    return len(words_a & words_b) / max(len(words_a | words_b), 1)


async def _enhance_with_consistency(
    backend: LlmBackend,
    model: str,
    claim: str,
    claim_type: str,
    grounds: list[str],
    context_segments: list[str],
    corpus_context: CorpusContext | None,
    metrics: RunMetrics,
) -> ImplicitWarrantOutput | None:
    drawn = await asyncio.gather(
        *(
            _enhance_implicit_warrant(
                backend=backend,
                model=model,
                claim=claim,
                claim_type=claim_type,
                grounds=grounds,
                context_segments=context_segments,
                corpus_context=corpus_context,
                temperature=0.3,
            )
            for _ in range(_WARRANT_SAMPLES)
        )
    )
    metrics.count("llm.warrant_enhance_calls", _WARRANT_SAMPLES)
    samples = [sample for sample in drawn if sample]
    if not samples:
        return None
    if len(samples) == 1:
        return samples[0]

    def agreement(candidate: ImplicitWarrantOutput) -> float:
        return sum(
            _word_overlap(candidate.text, other.text) for other in samples if other is not candidate
        )

    best = max(samples, key=agreement)
    if agreement(best) / (len(samples) - 1) >= _WARRANT_AGREE_THRESHOLD:
        return best
    return samples[0]


async def _enhance_implicit_warrant(
    backend: LlmBackend,
    model: str,
    claim: str,
    claim_type: str,
    grounds: list[str],
    context_segments: list[str],
    corpus_context: CorpusContext | None = None,
    temperature: float = 0.0,
) -> ImplicitWarrantOutput | None:
    try:
        prompt = build_implicit_warrant_prompt(
            claim, claim_type, grounds, context_segments, corpus_context
        )
        return await structured_completion(
            backend,
            model,
            [
                {"role": "system", "content": prompt["system"]},
                {"role": "user", "content": prompt["user"]},
            ],
            ImplicitWarrantOutput,
            temperature=temperature,
        )
    except Exception:
        logger.warning("implicit_warrant_enhancement_failed", exc_info=True)
        return None
