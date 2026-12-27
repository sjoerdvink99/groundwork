import logging
from base64 import b64encode
from collections.abc import AsyncGenerator
from typing import Any

import httpx
from openai import (
    APIConnectionError,
    APITimeoutError,
    AsyncOpenAI,
    ContentFilterFinishReasonError,
    LengthFinishReasonError,
    OpenAIError,
)
from openai.types.chat import ChatCompletionContentPartParam, ChatCompletionMessageParam
from openai.types.shared_params import ResponseFormatJSONSchema
from pydantic import BaseModel, ValidationError

from groundwork_shared.enums import LlmProvider
from groundwork_shared.llm.answers import record_answer
from groundwork_shared.llm.endpoint import LlmEndpoint
from groundwork_shared.llm.model import LlmMessage
from groundwork_shared.llm.retry import RetryPolicy
from groundwork_shared.llm.schema import strict_schema

logger = logging.getLogger(__name__)

_REASONING_PREFIXES = ("o1", "o3", "o4", "gpt-5")


def _user_content(message: LlmMessage) -> str | list[ChatCompletionContentPartParam]:
    if not message.images:
        return message.content
    pictures: list[ChatCompletionContentPartParam] = [
        {
            "type": "image_url",
            "image_url": {"url": f"data:image/png;base64,{b64encode(image).decode()}"},
        }
        for image in message.images
    ]
    return [*pictures, {"type": "text", "text": message.content}]


def _to_openai(messages: list[LlmMessage]) -> list[ChatCompletionMessageParam]:
    return [
        {"role": "system", "content": message.content}
        if message.role == "system"
        else {"role": "user", "content": _user_content(message)}
        for message in messages
    ]


class OpenAIChatModel:
    def __init__(self, endpoint: LlmEndpoint, client: AsyncOpenAI, retry: RetryPolicy) -> None:
        self._endpoint = endpoint
        self._client = client
        self._retry = retry

    @property
    def reads_images(self) -> bool:
        return self._endpoint.provider is LlmProvider.OPENAI

    def _sampling(self, temperature: float, max_tokens: int | None = None) -> dict[str, Any]:
        if self._endpoint.model.startswith(_REASONING_PREFIXES):
            return {}
        params: dict[str, Any] = {"temperature": temperature}
        if max_tokens is not None:
            params["max_tokens"] = max_tokens
        return params

    async def complete(
        self,
        messages: list[LlmMessage],
        *,
        temperature: float = 0.1,
        max_tokens: int | None = None,
        json_object: bool = False,
    ) -> str:
        params = self._sampling(temperature, max_tokens)
        if json_object:
            params["response_format"] = {"type": "json_object"}
        return await self._create(_to_openai(messages), params)

    async def _create(
        self, messages: list[ChatCompletionMessageParam], params: dict[str, Any]
    ) -> str:
        response = await self._retry.run(
            lambda: self._client.chat.completions.create(
                model=self._endpoint.model, messages=messages, **params
            )
        )
        record_answer(self._endpoint.model)
        return response.choices[0].message.content or ""

    async def stream_text(
        self, messages: list[LlmMessage], *, temperature: float = 0.2
    ) -> AsyncGenerator[str, None]:
        stream = await self._retry.run(
            lambda: self._client.chat.completions.create(
                model=self._endpoint.model,
                messages=_to_openai(messages),
                stream=True,
                **self._sampling(temperature),
            )
        )
        try:
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    yield chunk.choices[0].delta.content
            record_answer(self._endpoint.model)
        except httpx.TimeoutException as exc:
            raise APITimeoutError(exc.request) from exc
        except httpx.TransportError as exc:
            raise APIConnectionError(request=exc.request) from exc

    async def structured[T: BaseModel](
        self, messages: list[LlmMessage], response_model: type[T], *, temperature: float = 0.0
    ) -> T | None:
        if self._endpoint.provider is LlmProvider.LOCAL:
            return await self._guided(_to_openai(messages), response_model, temperature)
        return await self._native(_to_openai(messages), response_model, temperature)

    async def _native[T: BaseModel](
        self,
        messages: list[ChatCompletionMessageParam],
        response_model: type[T],
        temperature: float,
    ) -> T | None:
        try:
            response = await self._retry.run(
                lambda: self._client.beta.chat.completions.parse(
                    model=self._endpoint.model,
                    messages=messages,
                    response_format=response_model,
                    **self._sampling(temperature),
                )
            )
        except (LengthFinishReasonError, ContentFilterFinishReasonError, ValidationError) as exc:
            logger.warning("structured_reply_unusable error=%s", type(exc).__name__)
            return None
        record_answer(self._endpoint.model)
        return response.choices[0].message.parsed

    async def _guided[T: BaseModel](
        self,
        messages: list[ChatCompletionMessageParam],
        response_model: type[T],
        temperature: float,
    ) -> T | None:
        response_format: ResponseFormatJSONSchema = {
            "type": "json_schema",
            "json_schema": {
                "name": response_model.__name__,
                "schema": strict_schema(response_model),
            },
        }
        raw = await self._create(
            messages, {"temperature": temperature, "response_format": response_format}
        )
        try:
            return response_model.model_validate_json(raw)
        except ValidationError as exc:
            repair: list[ChatCompletionMessageParam] = [
                *messages,
                {"role": "assistant", "content": raw},
                {
                    "role": "user",
                    "content": (
                        f"Your response failed schema validation: {exc}. "
                        "Return only the corrected JSON."
                    ),
                },
            ]
        corrected = await self._create(
            repair, {"temperature": 0.0, "response_format": response_format}
        )
        try:
            return response_model.model_validate_json(corrected)
        except ValidationError:
            logger.warning("structured_reply_unusable error=ValidationError")
            return None

    async def verify(self) -> None:
        try:
            await self._client.models.retrieve(self._endpoint.model)
        except OpenAIError:
            await self._client.chat.completions.create(
                model=self._endpoint.model,
                messages=[{"role": "user", "content": "ping"}],
                **self._sampling(0.0, max_tokens=1),
            )

    async def close(self) -> None:
        await self._client.close()
