import asyncio
import json
import logging
from collections.abc import AsyncGenerator, Awaitable, Callable
from typing import cast

from groundwork_shared.llm import is_reasoning_model
from openai import (
    APIConnectionError,
    APITimeoutError,
    InternalServerError,
    RateLimitError,
)
from openai.types.chat import ChatCompletionMessageParam

from groundwork.infrastructure.openai import get_chat_client, workbench_model
from groundwork.llm.types import LlmMessage, LlmResponse, ToolCall, ToolDefinition

logger = logging.getLogger(__name__)

_providers: dict[str, "OpenAICompatibleProvider"] = {}

_RETRYABLE_ERRORS = (RateLimitError, APIConnectionError, APITimeoutError, InternalServerError)
_MAX_ATTEMPTS = 3
_INITIAL_BACKOFF_SECONDS = 1.0


async def _with_retries[T](operation: Callable[[], Awaitable[T]]) -> T:
    delay = _INITIAL_BACKOFF_SECONDS
    for attempt in range(_MAX_ATTEMPTS):
        try:
            return await operation()
        except _RETRYABLE_ERRORS as exc:
            if attempt == _MAX_ATTEMPTS - 1:
                raise
            logger.warning("llm_retry attempt=%d error=%s", attempt + 1, exc)
            await asyncio.sleep(delay)
            delay *= 2
    raise AssertionError("unreachable")


def sampling_params(model: str, temperature: float, max_tokens: int | None = None) -> dict:
    if is_reasoning_model(model):
        return {}
    params: dict = {"temperature": temperature}
    if max_tokens is not None:
        params["max_tokens"] = max_tokens
    return params


class OpenAICompatibleProvider:
    def __init__(self, model: str) -> None:
        self._model = model

    async def complete_with_tools(
        self,
        messages: list[LlmMessage],
        tools: list[ToolDefinition],
        *,
        temperature: float = 0.1,
        max_tokens: int | None = None,
        json_object: bool = False,
    ) -> LlmResponse:
        client = await get_chat_client()
        kwargs: dict = {
            "model": self._model,
            "messages": [m.to_openai() for m in messages],
            "stream": False,
            **sampling_params(self._model, temperature, max_tokens),
        }
        if tools:
            kwargs["tools"] = [t.to_openai() for t in tools]
        if json_object and not tools:
            kwargs["response_format"] = {"type": "json_object"}

        resp = await _with_retries(lambda: client.chat.completions.create(**kwargs))
        msg = resp.choices[0].message

        parsed_tool_calls: list[ToolCall] = []
        if msg.tool_calls:
            for tc in msg.tool_calls:
                try:
                    args: dict = json.loads(tc.function.arguments)
                except json.JSONDecodeError:
                    logger.warning("tool_call_bad_json tool=%s", tc.function.name)
                    args = {}
                parsed_tool_calls.append(ToolCall(id=tc.id, name=tc.function.name, arguments=args))

        return LlmResponse(
            content=msg.content or "",
            tool_calls=parsed_tool_calls,
            finish_reason=resp.choices[0].finish_reason or "stop",
        )

    async def stream_text(
        self,
        messages: list[LlmMessage],
        *,
        temperature: float = 0.2,
    ) -> AsyncGenerator[str, None]:
        client = await get_chat_client()

        async def _generate() -> AsyncGenerator[str, None]:
            stream = await _with_retries(
                lambda: client.chat.completions.create(
                    model=self._model,
                    messages=cast(
                        list[ChatCompletionMessageParam], [m.to_openai() for m in messages]
                    ),
                    stream=True,
                    **sampling_params(self._model, temperature),
                )
            )
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    yield chunk.choices[0].delta.content

        return _generate()


def get_provider(model: str | None = None) -> OpenAICompatibleProvider:
    m = model or workbench_model()
    if m not in _providers:
        _providers[m] = OpenAICompatibleProvider(m)
    return _providers[m]
