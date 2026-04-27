from typing import Literal

from pydantic import BaseModel, Field

LocateKind = Literal["claim", "evidence", "warrant", "qualifier", "rebuttal"]
SpaceId = Literal["claims", "evidence", "warrants", "qualifiers"]


class LocateItem(BaseModel):
    id: str
    text: str
    kind: LocateKind


class LocateRequest(BaseModel):
    items: list[LocateItem] = Field(max_length=24)


class LocateNeighbor(BaseModel):
    component_id: str
    argument_id: str
    component_type: str
    text: str
    similarity: float


class LocatePlacement(BaseModel):
    id: str
    space: SpaceId
    x: float
    y: float
    neighbors: list[LocateNeighbor]


class LocateResponse(BaseModel):
    placements: list[LocatePlacement]
