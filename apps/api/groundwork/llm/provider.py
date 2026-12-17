from collections.abc import AsyncGenerator
from typing import Protocol

from groundwork.llm.types import LlmMessage


class LLMProvider(Protocol):
    async def complete(
        self,
        messages: list[LlmMessage],
        *,
        temperature: float = 0.1,
        max_tokens: int | None = None,
        json_object: bool = False,
    ) -> str: ...

    async def stream_text(
        self,
        messages: list[LlmMessage],
        *,
        temperature: float = 0.2,
    ) -> AsyncGenerator[str, None]: ...
