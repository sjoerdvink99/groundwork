from typing import Any, Literal

from groundwork_shared.enums import OperationType, UseCase
from pydantic import BaseModel, field_validator


class AgentMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AuthoredClaim(BaseModel):
    id: str
    text: str


class SemanticGroup(BaseModel):
    label: str
    argument_ids: list[str] = []


class AgentRequest(BaseModel):
    messages: list[AgentMessage]
    selected_argument_ids: list[str] = []
    authored_claims: list[AuthoredClaim] = []
    semantic_groups: list[SemanticGroup] = []
    operation: OperationType | None = None
    hint: str | None = None
    use_case: UseCase = UseCase.SCIENCE

    @field_validator("messages")
    @classmethod
    def validate_last_message_length(cls, v: list[AgentMessage]) -> list[AgentMessage]:
        if v and len(v[-1].content) > 4096:
            raise ValueError("Query must be 4096 characters or fewer")
        return v


class SearchResultEvent(BaseModel):
    argument_ids: list[str]


class MessageDeltaEvent(BaseModel):
    delta: str


class AgentDoneEvent(BaseModel):
    argument_ids: list[str]
    elapsed_ms: int
    exit_reason: Literal["complete", "error"] = "complete"
    steps_completed: int = 0


class ErrorEvent(BaseModel):
    message: str


class RouteEvent(BaseModel):
    agent: str
    operation: str | None
    reason: str


class AgentStartEvent(BaseModel):
    agent: str
    step_id: str | None = None


class AgentEndEvent(BaseModel):
    agent: str
    step_id: str | None = None


class ReasoningEvent(BaseModel):
    agent: str
    text: str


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
