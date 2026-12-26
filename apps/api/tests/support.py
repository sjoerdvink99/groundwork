import uuid
from typing import Any, cast

from groundwork.agents.context import OperationContext
from groundwork.llm.provider import LLMProvider
from groundwork.repositories.embedding import EmbeddingRepository
from sqlalchemy.ext.asyncio import AsyncSession


class RecordingReporter:
    def __init__(self) -> None:
        self.steps: list[str] = []
        self.counts: list[tuple[int, int]] = []

    def step(self, text: str) -> None:
        self.steps.append(text)

    def progress(self, done: int, total: int) -> None:
        self.counts.append((done, total))


def operation_context(**overrides: Any) -> OperationContext:
    defaults: dict[str, Any] = {
        "corpus_id": uuid.uuid4(),
        "session": cast(AsyncSession, None),
        "embedding_repo": cast(EmbeddingRepository, None),
        "provider": cast(LLMProvider, None),
        "reporter": RecordingReporter(),
    }
    return OperationContext(**{**defaults, **overrides})
