from typing import Literal
from uuid import UUID

from groundwork_shared.grammar import NodeKind
from pydantic import BaseModel, Field


class CommandRequest(BaseModel):
    utterance: str = Field(min_length=1, max_length=500)


class GatherResult(BaseModel):
    intent: Literal["gather"] = "gather"
    reply: str
    query: str
    kinds: list[NodeKind]
    count: int | None
    argument_ids: list[UUID]


class FrameResult(BaseModel):
    intent: Literal["frame"] = "frame"
    reply: str
    claims: list[str]


class AskResult(BaseModel):
    intent: Literal["ask"] = "ask"
    reply: str
    question: str


class UnclearResult(BaseModel):
    intent: Literal["unclear"] = "unclear"
    reply: str


CommandResult = GatherResult | FrameResult | AskResult | UnclearResult
