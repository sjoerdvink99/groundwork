from dataclasses import dataclass, field
from uuid import UUID

from groundwork_shared.enums import OperationType, UseCase
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.agent import AgentRequest
from groundwork.repositories.embedding import EmbeddingRepository


@dataclass
class AuthoredClaimInput:
    id: str
    text: str


@dataclass
class SemanticGroupInput:
    label: str
    argument_ids: list[UUID]


@dataclass
class OperationContext:
    corpus_id: UUID
    session: AsyncSession
    embedding_repo: EmbeddingRepository
    selected_argument_ids: list[UUID]
    authored_claims: list[AuthoredClaimInput] = field(default_factory=list)
    semantic_groups: list[SemanticGroupInput] = field(default_factory=list)

    def grouped_argument_ids(self) -> list[UUID]:
        seen: set[UUID] = set()
        ordered: list[UUID] = []
        for group in self.semantic_groups:
            for argument_id in group.argument_ids:
                if argument_id not in seen:
                    seen.add(argument_id)
                    ordered.append(argument_id)
        return ordered


@dataclass
class AgentContext:
    request: AgentRequest
    query: str
    use_case: UseCase
    operation: OperationType | None
    hint: str | None
    op_ctx: OperationContext
