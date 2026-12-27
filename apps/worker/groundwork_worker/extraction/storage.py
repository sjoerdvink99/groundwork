import logging
import uuid

from groundwork_shared.components import claim_key
from groundwork_shared.enums import (
    ExtractionMethod,
    GroundsType,
    RebuttalAddressed,
    RebuttalType,
    RelationSource,
)
from groundwork_shared.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    SegmentModel,
    WarrantModel,
)
from sqlalchemy import select, update

from groundwork_worker._db import get_session
from groundwork_worker.dates import year_end, year_start
from groundwork_worker.extraction.document import (
    Anchor,
    Block,
    Extraction,
    Segment,
    StoredArgument,
    block_at,
)
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.prompts.schemas import (
    BackingOutput,
    ImplicitWarrantOutput,
    TemporalScopeOutput,
)
from groundwork_worker.quotes import locate

logger = logging.getLogger(__name__)


def anchor_quote(segment: Segment, blocks: list[Block], quote: str | None) -> tuple[Anchor, bool]:
    if not quote or not quote.strip():
        return Anchor(), False
    parts = [block for block in blocks if block.ordinal in segment.block_ids]
    for passage in (segment, *parts):
        if found := locate(passage.text, quote):
            start = passage.char_start + found[0]
            return Anchor(
                quote=passage.text[found[0] : found[1]],
                start=start,
                end=passage.char_start + found[1],
                block_id=block_at(blocks, start),
            ), False
    return Anchor(), True


def backing_source(backing: BackingOutput, document_year: int | None) -> RelationSource:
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


async def _stored_arguments(segment_id: uuid.UUID) -> dict[str, StoredArgument]:
    async with get_session() as session:
        rows = await session.execute(
            select(ArgumentModel.claim_key, ArgumentModel.id, ClaimModel.text)
            .join(ClaimModel, ClaimModel.argument_id == ArgumentModel.id)
            .where(ArgumentModel.segment_id == segment_id)
            .order_by(ArgumentModel.id)
        )
        return {
            key: StoredArgument(argument_id=argument_id, claim_text=text)
            for key, argument_id, text in rows.all()
        }


async def store_extraction(
    corpus_id: str,
    document_id: str,
    extraction: Extraction,
    blocks: list[Block],
    document_year: int | None,
    metrics: RunMetrics,
) -> list[StoredArgument]:
    output = extraction.output
    segment = extraction.segment
    stored = await _stored_arguments(segment.id)
    if output is None or not output.arguments:
        return list(stored.values())

    scope: TemporalScopeOutput | None = output.temporal_scope
    table_block = next(
        (block for block in blocks if block.ordinal in segment.block_ids and block.table), None
    )

    def anchor(quote: str | None) -> Anchor:
        found, missed = anchor_quote(segment, blocks, quote)
        if missed:
            metrics.count("quotes.unlocatable", 1)
            logger.debug("quote_not_located", extra={"segment": str(segment.id)})
        elif found.quote:
            metrics.count("quotes.located", 1)
        else:
            metrics.count("quotes.absent", 1)
        return found

    async with get_session() as session:
        for index, argument in enumerate(output.arguments):
            key = claim_key(argument.claim.text)
            if key in stored:
                continue

            record = ArgumentModel(
                document_id=uuid.UUID(document_id),
                corpus_id=uuid.UUID(corpus_id),
                segment_id=segment.id,
                claim_key=key,
            )
            session.add(record)
            await session.flush()

            claim_anchor = anchor(argument.claim.quote)
            claim = ClaimModel(
                argument_id=record.id,
                text=argument.claim.text,
                claim_type=str(argument.claim.claim_type),
                quote=claim_anchor.quote,
                quote_start=claim_anchor.start,
                quote_end=claim_anchor.end,
                block_id=claim_anchor.block_id,
                valid_from=year_start(scope.claim_valid_from_year if scope else None)
                or year_start(document_year),
                valid_until=year_end(scope.claim_valid_until_year if scope else None),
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
                grounds_anchor = anchor(grounds.quote)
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
                        valid_from=year_start(grounds.source_year) or year_start(document_year),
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
                    Anchor()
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
                    valid_from=year_start(scope.warrant_valid_from_year if scope else None)
                    or year_start(document_year),
                    valid_until=year_end(scope.warrant_valid_until_year if scope else None),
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
                        source=str(backing_source(backing, document_year)),
                        source_ref=backing.source_ref,
                        quote=backing_anchor.quote,
                        quote_start=backing_anchor.start,
                        quote_end=backing_anchor.end,
                        block_id=backing_anchor.block_id,
                        valid_from=year_start(backing.source_year) or year_start(document_year),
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
                        introduced_at=year_start(document_year),
                        target_claim_id=target_claim_id,
                        target_warrant_id=target_warrant_id,
                        quote=rebuttal_anchor.quote,
                        quote_start=rebuttal_anchor.start,
                        quote_end=rebuttal_anchor.end,
                        block_id=rebuttal_anchor.block_id,
                    )
                )

            stored[key] = StoredArgument(argument_id=record.id, claim_text=argument.claim.text)

        if stored:
            await session.execute(
                update(SegmentModel)
                .where(SegmentModel.id == segment.id)
                .values(passage_kind=str(output.passage_kind))
            )
        await session.commit()

    return list(stored.values())
