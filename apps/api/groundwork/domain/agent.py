from typing import Any, Literal

from groundwork_shared.enums import OperationType, UseCase
from pydantic import BaseModel, Field


class AuthoredClaim(BaseModel):
    id: str
    text: str


class SemanticGroup(BaseModel):
    label: str
    argument_ids: list[str] = []


class AgentRequest(BaseModel):
    operation: OperationType
    query: str = Field(min_length=1, max_length=4096)
    selected_argument_ids: list[str] = []
    authored_claims: list[AuthoredClaim] = []
    semantic_groups: list[SemanticGroup] = []
    hint: str | None = None
    use_case: UseCase = UseCase.SCIENCE


class ReasoningEvent(BaseModel):
    text: str


class ProgressEvent(BaseModel):
    done: int
    total: int


class CitationHandle(BaseModel):
    handle: str
    number: int
    argument_id: str
    component_id: str | None
    component_type: str
    text_preview: str


class CitationMapEvent(BaseModel):
    handles: list[CitationHandle]


class OperationResultEvent(BaseModel):
    operation: str
    payload: dict[str, Any]


class MessageDeltaEvent(BaseModel):
    delta: str


class MessageResetEvent(BaseModel):
    pass


class ErrorEvent(BaseModel):
    message: str


class AgentDoneEvent(BaseModel):
    exit_reason: Literal["complete", "error"]


AgentEvent = (
    ReasoningEvent
    | ProgressEvent
    | CitationMapEvent
    | OperationResultEvent
    | MessageDeltaEvent
    | MessageResetEvent
    | ErrorEvent
    | AgentDoneEvent
)

EVENT_NAMES: dict[type[AgentEvent], str] = {
    ReasoningEvent: "reasoning",
    ProgressEvent: "progress",
    CitationMapEvent: "citation_map",
    OperationResultEvent: "operation.result",
    MessageDeltaEvent: "message.delta",
    MessageResetEvent: "message.reset",
    ErrorEvent: "error",
    AgentDoneEvent: "agent.done",
}
