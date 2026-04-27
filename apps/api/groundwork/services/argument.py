import uuid

from groundwork_shared.blocks import TableData
from groundwork_shared.enums import (
    ClaimType,
    ExtractionMethod,
    GroundsType,
    QualifierStrength,
    RebuttalAddressed,
    RebuttalType,
    RelationSource,
    RetractionStatus,
    ValidationStatus,
    WarrantType,
)
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.entities import (
    ArgumentDetail,
    ArgumentRead,
    BackingRead,
    ClaimRead,
    DocumentRead,
    DocumentReader,
    GroundsRead,
    QualifierRead,
    ReaderPassage,
    ReaderSpan,
    RebuttalRead,
    WarrantRead,
)
from groundwork.repositories.argument import ArgumentRepository
from groundwork.repositories.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    DocumentModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    WarrantModel,
)


def _claim_to_read(c: ClaimModel) -> ClaimRead:
    return ClaimRead(
        id=c.id,
        argument_id=c.argument_id,
        text=c.text,
        claim_type=ClaimType(c.claim_type),
        topic_cluster_id=c.topic_cluster_id,
        quote=c.quote,
        valid_from=c.valid_from,
        valid_until=c.valid_until,
    )


def _qualifier_to_read(q: QualifierModel) -> QualifierRead:
    return QualifierRead(
        id=q.id,
        argument_id=q.argument_id,
        text=q.text,
        strength=QualifierStrength(q.strength),
        quote=q.quote,
    )


def _grounds_to_read(g: GroundsModel) -> GroundsRead:
    table = TableData.model_validate(g.table_data) if g.table_data else None
    return GroundsRead(
        id=g.id,
        argument_id=g.argument_id,
        text=g.text,
        grounds_type=GroundsType(g.grounds_type),
        is_grounded=g.is_grounded,
        quote=g.quote,
        table=table,
        valid_from=g.valid_from,
        valid_until=g.valid_until,
    )


def _warrant_to_read(w: WarrantModel) -> WarrantRead:
    return WarrantRead(
        id=w.id,
        argument_id=w.argument_id,
        text=w.text,
        warrant_type=WarrantType(w.warrant_type),
        reasoning_trace=w.reasoning_trace,
        extraction_method=ExtractionMethod(w.extraction_method),
        validation_status=ValidationStatus(w.validation_status),
        original_text=w.original_text,
        quote=w.quote,
        valid_from=w.valid_from,
        valid_until=w.valid_until,
        temporal_scope_text=w.temporal_scope_text,
    )


def _backing_to_read(b: BackingModel) -> BackingRead:
    return BackingRead(
        id=b.id,
        argument_id=b.argument_id,
        warrant_id=b.warrant_id,
        text=b.text,
        source=RelationSource(b.source),
        source_ref=b.source_ref,
        source_document_id=b.source_document_id,
        quote=b.quote,
        valid_from=b.valid_from,
        valid_until=b.valid_until,
    )


def _rebuttal_to_read(r: RebuttalModel) -> RebuttalRead:
    return RebuttalRead(
        id=r.id,
        argument_id=r.argument_id,
        text=r.text,
        rebuttal_type=RebuttalType(r.rebuttal_type),
        target_claim_id=r.target_claim_id,
        target_warrant_id=r.target_warrant_id,
        addressed=RebuttalAddressed(r.addressed),
        introduced_at=r.introduced_at,
        quote=r.quote,
    )


def _doc_to_read(d: DocumentModel) -> DocumentRead:
    return DocumentRead(
        id=d.id,
        corpus_id=d.corpus_id,
        filename=d.filename,
        title=d.title,
        authors=d.authors,
        year=d.year,
        doi=d.doi,
        source_type=d.source_type,
        sentence_count=d.sentence_count,
        created_at=d.created_at,
        publication_date=d.publication_date,
        retraction_status=RetractionStatus(d.retraction_status),
    )


def _arg_to_read(a: ArgumentModel) -> ArgumentRead:
    segment = a.segment
    return ArgumentRead(
        id=a.id,
        document_id=a.document_id,
        corpus_id=a.corpus_id,
        source_span_start=segment.char_start if segment else 0,
        source_span_end=segment.char_end if segment else 0,
        source_span_text=segment.text if segment else "",
        section_path=list(segment.section_path) if segment else [],
        created_at=a.created_at,
    )


_COMPONENT_TYPES = {
    "claims": "claim",
    "grounds": "grounds",
    "warrants": "warrant",
    "backings": "backing",
    "qualifiers": "qualifier",
    "rebuttals": "rebuttal",
}


def _spans_within(argument: ArgumentModel) -> list[ReaderSpan]:
    segment = argument.segment
    if segment is None:
        return []
    spans: list[ReaderSpan] = []
    for relationship, component_type in _COMPONENT_TYPES.items():
        for component in getattr(argument, relationship, []):
            start, end = component.quote_start, component.quote_end
            if start is None or end is None:
                continue
            relative_start = start - segment.char_start
            relative_end = end - segment.char_start
            if not 0 <= relative_start < relative_end <= len(segment.text):
                continue
            spans.append(
                ReaderSpan(
                    component_id=component.id,
                    component_type=component_type,
                    start=relative_start,
                    end=relative_end,
                )
            )
    return _non_overlapping(spans)


def _non_overlapping(spans: list[ReaderSpan]) -> list[ReaderSpan]:
    ordered = sorted(spans, key=lambda span: (span.start, -span.end))
    kept: list[ReaderSpan] = []
    cursor = 0
    for span in ordered:
        if span.start >= cursor:
            kept.append(span)
            cursor = span.end
    return kept


class ArgumentService:
    def __init__(self, session: AsyncSession) -> None:
        self._repo = ArgumentRepository(session)
        self._session = session

    async def get_document_reader(self, document_id: uuid.UUID) -> DocumentReader:
        arguments = await self._repo.list_by_document(document_id)
        passages = [
            ReaderPassage(
                argument_id=argument.id,
                text=argument.segment.text,
                start=argument.segment.char_start,
                end=argument.segment.char_end,
                section_path=list(argument.segment.section_path),
                spans=_spans_within(argument),
            )
            for argument in arguments
            if argument.segment is not None
        ]
        return DocumentReader(document_id=document_id, passages=passages)

    async def get_detail(self, argument_id: uuid.UUID) -> ArgumentDetail | None:
        arg = await self._repo.get_by_id(argument_id)
        if not arg:
            return None
        return ArgumentDetail(
            argument=_arg_to_read(arg),
            claim=_claim_to_read(arg.claims[0]) if arg.claims else None,
            qualifier=_qualifier_to_read(arg.qualifiers[0]) if arg.qualifiers else None,
            grounds=[_grounds_to_read(g) for g in arg.grounds],
            warrant=_warrant_to_read(arg.warrants[0]) if arg.warrants else None,
            backings=[_backing_to_read(b) for b in arg.backings],
            rebuttals=[_rebuttal_to_read(r) for r in arg.rebuttals],
            document=_doc_to_read(arg.document) if arg.document else None,
        )
