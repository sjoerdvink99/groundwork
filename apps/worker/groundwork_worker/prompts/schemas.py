from groundwork_shared.enums import (
    ClaimType,
    ExtractionMethod,
    GroundsType,
    PassageKind,
    QualifierStrength,
    RebuttalType,
    WarrantType,
)
from pydantic import BaseModel, Field


class ClaimOutput(BaseModel):
    text: str
    quote: str
    claim_type: ClaimType


class QualifierOutput(BaseModel):
    text: str
    quote: str
    strength: QualifierStrength


class GroundsOutput(BaseModel):
    text: str
    quote: str
    grounds_type: GroundsType
    source_year: int | None = None


class WarrantOutput(BaseModel):
    text: str
    quote: str | None = None
    warrant_type: WarrantType
    reasoning_trace: str
    extraction_method: ExtractionMethod = ExtractionMethod.INFERRED


class BackingOutput(BaseModel):
    text: str
    quote: str
    source_ref: str | None = None
    source_year: int | None = None


class RebuttalOutput(BaseModel):
    text: str
    quote: str
    rebuttal_type: RebuttalType
    addressed_in_text: bool = False


class TemporalScopeOutput(BaseModel):
    temporal_narrative: str
    claim_valid_from_year: int | None = None
    claim_valid_until_year: int | None = None
    warrant_valid_from_year: int | None = None
    warrant_valid_until_year: int | None = None
    temporal_scope_text: str | None = None


class ArgumentOutput(BaseModel):
    claim: ClaimOutput
    qualifier: QualifierOutput | None = None
    grounds: list[GroundsOutput] = Field(default_factory=list)
    warrant: WarrantOutput | None = None
    backings: list[BackingOutput] = Field(default_factory=list)
    rebuttals: list[RebuttalOutput] = Field(default_factory=list)


class ToulminExtractionOutput(BaseModel):
    passage_kind: PassageKind
    arguments: list[ArgumentOutput] = Field(default_factory=list)
    temporal_scope: TemporalScopeOutput | None = None


class TableReadingOutput(BaseModel):
    bears_on_claim: bool
    reading: str


class WarrantVerificationOutput(BaseModel):
    is_valid: bool
    reasoning: str
    refined_warrant: str | None = None
    valid_until_estimate_year: int | None = None


class CriticalQuestionResult(BaseModel):
    passed: bool
    issue: str | None = None


class CriticalQuestionsOutput(BaseModel):
    data_adequacy: CriticalQuestionResult
    warrant_validity: CriticalQuestionResult
    backing_sufficiency: CriticalQuestionResult
    grounds_claim_entailment: CriticalQuestionResult
    revised_qualifier_strength: QualifierStrength


class ImplicitWarrantOutput(BaseModel):
    text: str
    warrant_type: WarrantType
    reasoning_trace: str


class ClaimIdentityOutput(BaseModel):
    same_assertion: bool
    reason: str


class CommunitySummaryOutput(BaseModel):
    label: str
    summary: str
    main_claim: str
    shared_warrant_theme: str


class ClusterLabel(BaseModel):
    index: int
    label: str


class ClusterLabelsOutput(BaseModel):
    labels: list[ClusterLabel] = Field(default_factory=list)
