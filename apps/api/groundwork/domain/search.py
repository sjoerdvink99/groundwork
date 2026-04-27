from typing import Literal
from uuid import UUID

from pydantic import BaseModel

SearchResultKind = Literal["claim", "grounds", "warrant", "backing", "qualifier", "rebuttal"]


class SearchResult(BaseModel):
    kind: SearchResultKind
    id: str
    argument_id: str
    document_id: str
    text: str


class SearchResponse(BaseModel):
    results: list[SearchResult]


class ComponentHit(BaseModel):
    component_id: UUID
    argument_id: UUID
    component_type: SearchResultKind
    text: str
