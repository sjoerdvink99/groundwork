from uuid import UUID

from groundwork_shared.grammar import COMPONENT_KINDS, NodeKind
from pydantic import BaseModel, Field, field_validator


class AnnotationRequest(BaseModel):
    kind: NodeKind
    start: int = Field(ge=0)
    end: int = Field(gt=0)
    argument_id: UUID | None = None

    @field_validator("kind")
    @classmethod
    def names_a_component(cls, kind: NodeKind) -> NodeKind:
        if kind not in COMPONENT_KINDS:
            raise ValueError(f"{kind} is not a Toulmin component")
        return kind


class Annotation(BaseModel):
    id: UUID
    argument_id: UUID
