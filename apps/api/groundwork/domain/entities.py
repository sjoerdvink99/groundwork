from datetime import date, datetime
from typing import Literal
from uuid import UUID

from groundwork_shared.blocks import TableData
from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import (
    ClaimType,
    ExtractionMethod,
    GroundsType,
    PipelineStage,
    QualifierStrength,
    RebuttalAddressed,
    RebuttalType,
    RelationSource,
    RetractionStatus,
    ValidationStatus,
    WarrantType,
)
from pydantic import BaseModel, Field


class CorpusCreate(BaseModel):
    name: str
    description: str = ""
    tags: list[str] = Field(default_factory=list)
    context: CorpusContext | None = None


class CorpusRead(BaseModel):
    id: UUID
    name: str
    description: str
    tags: list[str]
    context: CorpusContext | None = None
    created_at: datetime
    document_count: int = 0
    argument_count: int = 0


class ArgumentSpan(BaseModel):
    argument_id: UUID
    start: int
    end: int


class DocumentRead(BaseModel):
    id: UUID
    corpus_id: UUID
    filename: str
    title: str
    authors: list[str]
    year: int | None
    doi: str | None
    source_type: str
    sentence_count: int
    char_count: int = 0
    created_at: datetime
    publication_date: date | None = None
    retraction_status: RetractionStatus = RetractionStatus.ACTIVE
    argument_spans: list[ArgumentSpan] = Field(default_factory=list)


class ReaderSpan(BaseModel):
    component_id: UUID
    component_type: str
    start: int
    end: int


class ReaderPassage(BaseModel):
    argument_id: UUID
    text: str
    start: int
    end: int
    section_path: list[str] = Field(default_factory=list)
    spans: list[ReaderSpan] = Field(default_factory=list)


class DocumentReader(BaseModel):
    document_id: UUID
    passages: list[ReaderPassage] = Field(default_factory=list)


class ArgumentRead(BaseModel):
    id: UUID
    document_id: UUID
    corpus_id: UUID
    source_span_start: int
    source_span_end: int
    source_span_text: str
    section_path: list[str] = Field(default_factory=list)
    created_at: datetime


class ClaimRead(BaseModel):
    id: UUID
    argument_id: UUID
    text: str
    claim_type: ClaimType
    topic_cluster_id: UUID | None
    quote: str | None = None
    valid_from: date | None = None
    valid_until: date | None = None


class QualifierRead(BaseModel):
    id: UUID
    argument_id: UUID
    text: str
    strength: QualifierStrength
    quote: str | None = None


class GroundsRead(BaseModel):
    id: UUID
    argument_id: UUID
    text: str
    grounds_type: GroundsType
    is_grounded: bool | None = None
    quote: str | None = None
    table: TableData | None = None
    valid_from: date | None = None
    valid_until: date | None = None


class WarrantRead(BaseModel):
    id: UUID
    argument_id: UUID
    text: str
    warrant_type: WarrantType
    reasoning_trace: str
    extraction_method: ExtractionMethod
    validation_status: ValidationStatus
    original_text: str | None
    quote: str | None = None
    valid_from: date | None = None
    valid_until: date | None = None
    temporal_scope_text: str | None = None


class BackingRead(BaseModel):
    id: UUID
    argument_id: UUID
    warrant_id: UUID | None
    text: str
    source: RelationSource
    source_ref: str | None
    source_document_id: UUID | None = None
    quote: str | None = None
    valid_from: date | None = None
    valid_until: date | None = None


class RebuttalRead(BaseModel):
    id: UUID
    argument_id: UUID
    text: str
    rebuttal_type: RebuttalType
    target_claim_id: UUID | None
    target_warrant_id: UUID | None
    addressed: RebuttalAddressed
    quote: str | None = None
    introduced_at: date | None = None


class ArgumentDetail(BaseModel):
    argument: ArgumentRead
    claim: ClaimRead | None = None
    qualifier: QualifierRead | None = None
    grounds: list[GroundsRead] = Field(default_factory=list)
    warrant: WarrantRead | None = None
    backings: list[BackingRead] = Field(default_factory=list)
    rebuttals: list[RebuttalRead] = Field(default_factory=list)
    document: DocumentRead | None = None


class PipelineRunRead(BaseModel):
    id: UUID
    corpus_id: UUID
    stage: PipelineStage
    progress: float
    total_documents: int
    processed_documents: int
    error_message: str | None
    started_at: datetime
    completed_at: datetime | None
    stalled: bool = False
    metrics: dict = Field(default_factory=dict)


class PipelineTriggerRequest(BaseModel):
    pass


class ToulminComponentNode(BaseModel):
    id: UUID
    component_type: Literal["claim", "grounds", "warrant", "backing", "qualifier", "rebuttal"]
    text: str
    argument_id: UUID
    document_id: UUID
    topic_cluster_id: UUID | None = None
    claim_type: ClaimType | None = None
    grounds_type: GroundsType | None = None
    warrant_type: WarrantType | None = None
    validation_status: ValidationStatus | None = None
    addressed: RebuttalAddressed | None = None
    qualifier_strength: QualifierStrength | None = None
    backing_source: RelationSource | None = None
    valid_from: date | None = None
    valid_until: date | None = None
    projection_x: float | None = None
    projection_y: float | None = None


ToulminEdgeType = Literal[
    "GROUNDS_FOR",
    "WARRANTS",
    "DRAWS_ON",
    "MEMBER_OF",
    "BACKS",
    "QUALIFIES",
    "REBUTS",
    "UNDERMINES",
    "CORROBORATES",
    "REPLICATES",
    "REFINES",
    "CONTENDS",
    "SIMILAR",
]


class ToulminComponentEdge(BaseModel):
    source_id: UUID
    target_id: UUID
    edge_type: ToulminEdgeType


class TopicCluster(BaseModel):
    id: UUID
    label: str
    representative_claim: str
    argument_count: int


class ToulminGraphData(BaseModel):
    nodes: list[ToulminComponentNode]
    edges: list[ToulminComponentEdge]
    topic_clusters: list[TopicCluster] = []
