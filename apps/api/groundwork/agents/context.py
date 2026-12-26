from dataclasses import dataclass, field
from uuid import UUID

from groundwork_shared.enums import OperationType, UseCase
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.agents.reporting import Reporter
from groundwork.llm.provider import LLMProvider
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
    provider: LLMProvider
    reporter: Reporter
    selected_argument_ids: list[UUID] = field(default_factory=list)
    authored_claims: list[AuthoredClaimInput] = field(default_factory=list)
    semantic_groups: list[SemanticGroupInput] = field(default_factory=list)
    hint: str | None = None

    def grouped_argument_ids(self) -> list[UUID]:
        return list(
            dict.fromkeys(
                argument_id for group in self.semantic_groups for argument_id in group.argument_ids
            )
        )


@dataclass
class AgentTurn:
    query: str
    use_case: UseCase
    operation: OperationType
