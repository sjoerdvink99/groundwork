from collections.abc import AsyncGenerator
from typing import Protocol

from groundwork.llm.types import LlmMessage, LlmResponse, ToolDefinition


class LLMProvider(Protocol):
    async def complete_with_tools(
        self,
        messages: list[LlmMessage],
        tools: list[ToolDefinition],
        *,
        temperature: float = 0.1,
        max_tokens: int | None = None,
        json_object: bool = False,
    ) -> LlmResponse: ...

    async def stream_text(
        self,
        messages: list[LlmMessage],
        *,
        temperature: float = 0.2,
    ) -> AsyncGenerator[str, None]: ...
