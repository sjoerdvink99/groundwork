from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Literal, Protocol

from pydantic import BaseModel


@dataclass(frozen=True)
class LlmMessage:
    role: Literal["system", "user"]
    content: str
    images: tuple[bytes, ...] = ()


@dataclass(frozen=True)
class StreamRestart:
    reason: str


class ChatModel(Protocol):
    @property
    def reads_images(self) -> bool: ...

    async def complete(
        self,
        messages: list[LlmMessage],
        *,
        temperature: float = 0.1,
        max_tokens: int | None = None,
        json_object: bool = False,
    ) -> str: ...

    def stream_text(
        self, messages: list[LlmMessage], *, temperature: float = 0.2
    ) -> AsyncGenerator[str | StreamRestart, None]: ...

    async def structured[T: BaseModel](
        self, messages: list[LlmMessage], response_model: type[T], *, temperature: float = 0.0
    ) -> T | None: ...

    async def verify(self) -> None: ...

    async def close(self) -> None: ...
