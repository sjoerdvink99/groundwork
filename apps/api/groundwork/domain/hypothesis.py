from typing import Literal

from pydantic import BaseModel


class StanceInput(BaseModel):
    stance: Literal["support", "attack", "neutral"]


class ReweighEvidence(BaseModel):
    argument_id: str
    component_id: str | None = None
    component_type: str = "claim"
    stances: dict[str, StanceInput] = {}


class ReweighHypothesis(BaseModel):
    id: str
    text: str = ""


class ReweighRequest(BaseModel):
    hypotheses: list[ReweighHypothesis]
    evidence: list[ReweighEvidence] = []


class ReweighHypothesisResult(BaseModel):
    id: str
    support_count: int
    attack_count: int


class ReweighResponse(BaseModel):
    hypotheses: list[ReweighHypothesisResult]
    ranking: list[str]
