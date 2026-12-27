import uuid
from datetime import UTC, date, datetime

from sqlalchemy import (
    REAL,
    Boolean,
    CheckConstraint,
    Date,
    ForeignKey,
    Integer,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, TIMESTAMP, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, declared_attr, mapped_column, relationship

from groundwork_shared.blocks import BoundingBox, ParsedBlock, TableData
from groundwork_shared.enums import BlockKind


class Base(DeclarativeBase):
    pass


def _uuid() -> uuid.UUID:
    return uuid.uuid4()


def _now() -> datetime:
    return datetime.now(UTC)


class Provenance:
    quote: Mapped[str | None] = mapped_column(Text, nullable=True)
    quote_start: Mapped[int | None] = mapped_column(Integer, nullable=True)
    quote_end: Mapped[int | None] = mapped_column(Integer, nullable=True)
    origin: Mapped[str] = mapped_column(
        Text, nullable=False, default="extracted", server_default="extracted"
    )

    @declared_attr
    def block_id(cls) -> Mapped[uuid.UUID | None]:  # noqa: N805
        return mapped_column(
            UUID(as_uuid=True),
            ForeignKey("document_blocks.id", ondelete="SET NULL"),
            nullable=True,
        )


class CorpusModel(Base):
    __tablename__ = "corpora"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    tags: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    context: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, default=_now, server_default=func.now()
    )

    documents: Mapped[list["DocumentModel"]] = relationship(
        back_populates="corpus", cascade="all, delete-orphan"
    )
    arguments: Mapped[list["ArgumentModel"]] = relationship(
        back_populates="corpus", cascade="all, delete-orphan"
    )
    pipeline_runs: Mapped[list["PipelineRunModel"]] = relationship(
        back_populates="corpus", cascade="all, delete-orphan"
    )
    topic_clusters: Mapped[list["TopicClusterModel"]] = relationship(
        back_populates="corpus", cascade="all, delete-orphan"
    )
    community_summaries: Mapped[list["CommunitySummaryModel"]] = relationship(
        back_populates="corpus", cascade="all, delete-orphan"
    )


class DocumentModel(Base):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    corpus_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("corpora.id", ondelete="CASCADE"), nullable=False
    )
    filename: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False, default="")
    authors: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    doi: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_type: Mapped[str] = mapped_column(Text, nullable=False, default="")
    content_hash: Mapped[str] = mapped_column(Text, nullable=False, default="")
    storage_key: Mapped[str] = mapped_column(Text, nullable=False, default="")
    sentence_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    char_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    page_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, default=_now, server_default=func.now()
    )
    publication_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    retraction_status: Mapped[str] = mapped_column(Text, nullable=False, default="active")
    retraction_date: Mapped[date | None] = mapped_column(Date, nullable=True)

    corpus: Mapped[CorpusModel] = relationship(back_populates="documents")
    arguments: Mapped[list["ArgumentModel"]] = relationship(
        back_populates="document", cascade="all, delete-orphan"
    )
    blocks: Mapped[list["DocumentBlockModel"]] = relationship(
        back_populates="document", cascade="all, delete-orphan"
    )
    segments: Mapped[list["SegmentModel"]] = relationship(
        back_populates="document", cascade="all, delete-orphan"
    )


class DocumentBlockModel(Base):
    __tablename__ = "document_blocks"
    __table_args__ = (UniqueConstraint("document_id", "ordinal"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False
    )
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    section_path: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    page_no: Mapped[int | None] = mapped_column(Integer, nullable=True)
    bbox: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    char_start: Mapped[int] = mapped_column(Integer, nullable=False)
    char_end: Mapped[int] = mapped_column(Integer, nullable=False)
    self_ref: Mapped[str] = mapped_column(Text, nullable=False, default="")
    table_data: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    document: Mapped[DocumentModel] = relationship(back_populates="blocks")

    @property
    def parsed(self) -> ParsedBlock:
        return ParsedBlock(
            ordinal=self.ordinal,
            kind=BlockKind(self.kind),
            text=self.text,
            section_path=self.section_path,
            page_no=self.page_no,
            bbox=BoundingBox.model_validate(self.bbox) if self.bbox else None,
            char_start=self.char_start,
            char_end=self.char_end,
            self_ref=self.self_ref,
            table=TableData.model_validate(self.table_data) if self.table_data else None,
        )


class SegmentModel(Base):
    __tablename__ = "segments"
    __table_args__ = (UniqueConstraint("document_id", "ordinal"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False
    )
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    char_start: Mapped[int] = mapped_column(Integer, nullable=False)
    char_end: Mapped[int] = mapped_column(Integer, nullable=False)
    section_path: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    block_ids: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    passage_kind: Mapped[str | None] = mapped_column(Text, nullable=True)

    document: Mapped[DocumentModel] = relationship(back_populates="segments")
    arguments: Mapped[list["ArgumentModel"]] = relationship(back_populates="segment")


class ArgumentModel(Base):
    __tablename__ = "arguments"
    __table_args__ = (UniqueConstraint("segment_id", "claim_key"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False
    )
    corpus_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("corpora.id", ondelete="CASCADE"), nullable=False
    )
    segment_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("segments.id", ondelete="CASCADE"), nullable=True
    )
    claim_key: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, default=_now, server_default=func.now()
    )

    document: Mapped[DocumentModel] = relationship(back_populates="arguments")
    corpus: Mapped[CorpusModel] = relationship(back_populates="arguments")
    segment: Mapped[SegmentModel | None] = relationship(back_populates="arguments")
    claims: Mapped[list["ClaimModel"]] = relationship(
        back_populates="argument", cascade="all, delete-orphan"
    )
    qualifiers: Mapped[list["QualifierModel"]] = relationship(
        back_populates="argument", cascade="all, delete-orphan"
    )
    grounds: Mapped[list["GroundsModel"]] = relationship(
        back_populates="argument", cascade="all, delete-orphan"
    )
    warrants: Mapped[list["WarrantModel"]] = relationship(
        back_populates="argument", cascade="all, delete-orphan"
    )
    backings: Mapped[list["BackingModel"]] = relationship(
        back_populates="argument", cascade="all, delete-orphan"
    )
    rebuttals: Mapped[list["RebuttalModel"]] = relationship(
        back_populates="argument", cascade="all, delete-orphan"
    )

    @property
    def span(self) -> tuple[int, int] | None:
        if self.segment:
            return self.segment.char_start, self.segment.char_end
        quoted = next((c for c in self.claims if c.quote_start is not None), None)
        if quoted is None or quoted.quote_start is None or quoted.quote_end is None:
            return None
        return quoted.quote_start, quoted.quote_end

    @property
    def passage(self) -> str:
        if self.segment:
            return self.segment.text
        return next((claim.quote for claim in self.claims if claim.quote), "")


class ClaimModel(Provenance, Base):
    __tablename__ = "claims"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    argument_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arguments.id", ondelete="CASCADE"), nullable=False
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    claim_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    topic_cluster_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("topic_clusters.id", ondelete="SET NULL"), nullable=True
    )
    merged_quotes: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default="[]"
    )
    valid_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    projection_x: Mapped[float | None] = mapped_column(REAL, nullable=True)
    projection_y: Mapped[float | None] = mapped_column(REAL, nullable=True)

    argument: Mapped[ArgumentModel] = relationship(back_populates="claims")


class QualifierModel(Provenance, Base):
    __tablename__ = "qualifiers"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    argument_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arguments.id", ondelete="CASCADE"), nullable=False
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    strength: Mapped[str | None] = mapped_column(Text, nullable=True)
    projection_x: Mapped[float | None] = mapped_column(REAL, nullable=True)
    projection_y: Mapped[float | None] = mapped_column(REAL, nullable=True)

    argument: Mapped[ArgumentModel] = relationship(back_populates="qualifiers")


class GroundsModel(Provenance, Base):
    __tablename__ = "grounds"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    argument_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arguments.id", ondelete="CASCADE"), nullable=False
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    grounds_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_grounded: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    supporting_passages: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default="[]"
    )
    table_data: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    valid_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    projection_x: Mapped[float | None] = mapped_column(REAL, nullable=True)
    projection_y: Mapped[float | None] = mapped_column(REAL, nullable=True)

    argument: Mapped[ArgumentModel] = relationship(back_populates="grounds")
    backings: Mapped[list["BackingModel"]] = relationship(back_populates="grounds_ref")


class WarrantModel(Provenance, Base):
    __tablename__ = "warrants"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    argument_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arguments.id", ondelete="CASCADE"), nullable=False
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    warrant_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    reasoning_trace: Mapped[str] = mapped_column(Text, nullable=False, default="")
    extraction_method: Mapped[str] = mapped_column(Text, nullable=False, default="inferred")
    validation_status: Mapped[str] = mapped_column(Text, nullable=False, default="pending")
    original_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    valid_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    temporal_scope_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    projection_x: Mapped[float | None] = mapped_column(REAL, nullable=True)
    projection_y: Mapped[float | None] = mapped_column(REAL, nullable=True)

    argument: Mapped[ArgumentModel] = relationship(back_populates="warrants")
    backings: Mapped[list["BackingModel"]] = relationship(back_populates="warrant")
    rebuttals_targeting: Mapped[list["RebuttalModel"]] = relationship(
        back_populates="target_warrant", foreign_keys="RebuttalModel.target_warrant_id"
    )
    similarities_a: Mapped[list["WarrantSimilarityModel"]] = relationship(
        back_populates="warrant_a",
        foreign_keys="WarrantSimilarityModel.warrant_id_a",
    )
    similarities_b: Mapped[list["WarrantSimilarityModel"]] = relationship(
        back_populates="warrant_b",
        foreign_keys="WarrantSimilarityModel.warrant_id_b",
    )


class BackingModel(Provenance, Base):
    __tablename__ = "backings"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    argument_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arguments.id", ondelete="CASCADE"), nullable=False
    )
    warrant_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("warrants.id", ondelete="SET NULL"), nullable=True
    )
    grounds_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("grounds.id", ondelete="SET NULL"), nullable=True
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False, default="same_doc")
    source_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True
    )
    valid_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    projection_x: Mapped[float | None] = mapped_column(REAL, nullable=True)
    projection_y: Mapped[float | None] = mapped_column(REAL, nullable=True)

    argument: Mapped[ArgumentModel] = relationship(back_populates="backings")
    warrant: Mapped[WarrantModel | None] = relationship(back_populates="backings")
    grounds_ref: Mapped[GroundsModel | None] = relationship(back_populates="backings")


class RebuttalModel(Provenance, Base):
    __tablename__ = "rebuttals"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    argument_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arguments.id", ondelete="CASCADE"), nullable=False
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    rebuttal_type: Mapped[str] = mapped_column(Text, nullable=False)
    target_claim_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("claims.id"), nullable=True
    )
    target_warrant_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("warrants.id"), nullable=True
    )
    addressed: Mapped[str] = mapped_column(Text, nullable=False, default="no")
    introduced_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    projection_x: Mapped[float | None] = mapped_column(REAL, nullable=True)
    projection_y: Mapped[float | None] = mapped_column(REAL, nullable=True)

    argument: Mapped[ArgumentModel] = relationship(back_populates="rebuttals")
    target_warrant: Mapped[WarrantModel | None] = relationship(
        back_populates="rebuttals_targeting",
        foreign_keys=[target_warrant_id],
    )


class CrossDocRelationModel(Base):
    __tablename__ = "cross_doc_relations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    source_argument_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arguments.id", ondelete="CASCADE"), nullable=False
    )
    target_argument_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arguments.id", ondelete="CASCADE"), nullable=False
    )
    relation_type: Mapped[str] = mapped_column(Text, nullable=False)
    confidence: Mapped[float] = mapped_column(REAL, nullable=False, default=0.0)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, default=_now, server_default=func.now()
    )


class WarrantSimilarityModel(Base):
    __tablename__ = "warrant_similarities"
    __table_args__ = (
        UniqueConstraint("warrant_id_a", "warrant_id_b"),
        CheckConstraint("warrant_id_a < warrant_id_b"),
    )

    warrant_id_a: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warrants.id", ondelete="CASCADE"),
        primary_key=True,
    )
    warrant_id_b: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warrants.id", ondelete="CASCADE"),
        primary_key=True,
    )
    similarity: Mapped[float] = mapped_column(REAL, nullable=False)

    warrant_a: Mapped[WarrantModel] = relationship(
        back_populates="similarities_a",
        foreign_keys=[warrant_id_a],
    )
    warrant_b: Mapped[WarrantModel] = relationship(
        back_populates="similarities_b",
        foreign_keys=[warrant_id_b],
    )


class TopicClusterModel(Base):
    __tablename__ = "topic_clusters"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    corpus_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("corpora.id", ondelete="CASCADE"), nullable=False
    )
    label: Mapped[str] = mapped_column(Text, nullable=False)
    representative_claim: Mapped[str] = mapped_column(Text, nullable=False)
    argument_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    corpus: Mapped[CorpusModel] = relationship(back_populates="topic_clusters")


class PipelineRunModel(Base):
    __tablename__ = "pipeline_runs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    corpus_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("corpora.id", ondelete="CASCADE"), nullable=False
    )
    stage: Mapped[str] = mapped_column(Text, nullable=False, default="queued")
    progress: Mapped[float] = mapped_column(REAL, nullable=False, default=0.0)
    total_documents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    processed_documents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    metrics: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    started_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, default=_now, server_default=func.now()
    )
    completed_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)

    corpus: Mapped[CorpusModel] = relationship(back_populates="pipeline_runs")


class RunMetricModel(Base):
    __tablename__ = "run_metrics"

    run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("pipeline_runs.id", ondelete="CASCADE"),
        primary_key=True,
    )
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    value: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class CommunitySummaryModel(Base):
    __tablename__ = "community_summaries"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=_uuid)
    corpus_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("corpora.id", ondelete="CASCADE"), nullable=False
    )
    argument_ids: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default="[]"
    )
    label: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    main_claim: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    shared_warrant_theme: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    representative_argument_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("arguments.id", ondelete="SET NULL"), nullable=True
    )
    argument_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), nullable=False, default=_now, server_default=func.now()
    )

    corpus: Mapped["CorpusModel"] = relationship(back_populates="community_summaries")
