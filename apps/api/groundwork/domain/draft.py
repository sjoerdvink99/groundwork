from groundwork_shared.grammar import NodeKind
from pydantic import BaseModel, Field


class DraftContext(BaseModel):
    kind: NodeKind
    text: str = Field(min_length=1, max_length=2000)


class DraftRequest(BaseModel):
    kind: NodeKind
    seed: str = Field(min_length=1, max_length=2000)
    context: list[DraftContext] = Field(default_factory=list, max_length=12)


class DraftResult(BaseModel):
    draft: str
