import uuid

from groundwork_shared.blocks import TableData
from groundwork_shared.enums import (
    ClaimType,
    ComponentOrigin,
    ExtractionMethod,
    GroundsType,
    QualifierStrength,
    RebuttalAddressed,
    RebuttalType,
    RelationSource,
    ValidationStatus,
    WarrantType,
)
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.entities import (
    ArgumentDetail,
    ArgumentRead,
    BackingRead,
    ClaimRead,
    GroundsRead,
    QualifierRead,
    RebuttalRead,
    WarrantRead,
)
from groundwork.repositories.argument import ArgumentRepository
from groundwork.repositories.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    WarrantModel,
)
from groundwork.services.document import document_to_read


def _claim_to_read(c: ClaimModel) -> ClaimRead:
    return ClaimRead(
        id=c.id,
        origin=ComponentOrigin(c.origin),
        argument_id=c.argument_id,
        text=c.text,
        claim_type=ClaimType(c.claim_type) if c.claim_type else None,
        topic_cluster_id=c.topic_cluster_id,
        quote=c.quote,
        valid_from=c.valid_from,
        valid_until=c.valid_until,
    )


def _qualifier_to_read(q: QualifierModel) -> QualifierRead:
    return QualifierRead(
        id=q.id,
        origin=ComponentOrigin(q.origin),
        argument_id=q.argument_id,
        text=q.text,
        strength=QualifierStrength(q.strength) if q.strength else None,
        quote=q.quote,
    )


def _grounds_to_read(g: GroundsModel) -> GroundsRead:
    table = TableData.model_validate(g.table_data) if g.table_data else None
    return GroundsRead(
        id=g.id,
        origin=ComponentOrigin(g.origin),
        argument_id=g.argument_id,
        text=g.text,
        grounds_type=GroundsType(g.grounds_type) if g.grounds_type else None,
        is_grounded=g.is_grounded,
        quote=g.quote,
        table=table,
        valid_from=g.valid_from,
        valid_until=g.valid_until,
    )


def _warrant_to_read(w: WarrantModel) -> WarrantRead:
    return WarrantRead(
        id=w.id,
        origin=ComponentOrigin(w.origin),
        argument_id=w.argument_id,
        text=w.text,
        warrant_type=WarrantType(w.warrant_type) if w.warrant_type else None,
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
        origin=ComponentOrigin(b.origin),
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
        origin=ComponentOrigin(r.origin),
        argument_id=r.argument_id,
        text=r.text,
        rebuttal_type=RebuttalType(r.rebuttal_type),
        target_claim_id=r.target_claim_id,
        target_warrant_id=r.target_warrant_id,
        addressed=RebuttalAddressed(r.addressed),
        introduced_at=r.introduced_at,
        quote=r.quote,
    )


def _arg_to_read(a: ArgumentModel) -> ArgumentRead:
    segment = a.segment
    start, end = a.span or (0, 0)
    return ArgumentRead(
        id=a.id,
        document_id=a.document_id,
        corpus_id=a.corpus_id,
        source_span_start=start,
        source_span_end=end,
        source_span_text=a.passage,
        section_path=list(segment.section_path) if segment else [],
        created_at=a.created_at,
    )


class ArgumentService:
    def __init__(self, session: AsyncSession) -> None:
        self._repo = ArgumentRepository(session)
        self._session = session

    async def get_detail(self, argument_id: uuid.UUID) -> ArgumentDetail | None:
        arg = await self._repo.get_by_id(argument_id)
        if not arg:
            return None
        return ArgumentDetail(
            argument=_arg_to_read(arg),
            claim=_claim_to_read(arg.claims[0]) if arg.claims else None,
            qualifiers=[_qualifier_to_read(q) for q in arg.qualifiers],
            grounds=[_grounds_to_read(g) for g in arg.grounds],
            warrants=[_warrant_to_read(w) for w in arg.warrants],
            backings=[_backing_to_read(b) for b in arg.backings],
            rebuttals=[_rebuttal_to_read(r) for r in arg.rebuttals],
            document=document_to_read(arg.document) if arg.document else None,
        )
