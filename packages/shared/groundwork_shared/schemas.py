from pydantic import BaseModel, Field

from groundwork_shared.enums import RelationType


class GroundingCheckResult(BaseModel):
    is_grounded: bool
    supporting_passages: list[str] = Field(default_factory=list)
    reasoning: str
    quantitative_check_passed: bool = True


class CrossDocRelationResult(BaseModel):
    relation_type: RelationType | None
    confidence: float = Field(ge=0.0, le=1.0)
    reasoning: str
