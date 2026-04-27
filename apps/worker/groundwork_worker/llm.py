import asyncio
import copy
import json
import os
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from groundwork_shared.enums import LlmProvider
from groundwork_shared.llm import is_reasoning_model
from openai import (
    APIConnectionError,
    APITimeoutError,
    AsyncOpenAI,
    InternalServerError,
    RateLimitError,
)
from pydantic import BaseModel, ValidationError

from groundwork_worker.config import PipelineConfig, get_config
from groundwork_worker.credentials import resolve

_client: AsyncOpenAI | None = None
_slot_clients: dict[tuple[str, str], AsyncOpenAI] = {}

_RETRYABLE_ERRORS = (RateLimitError, APIConnectionError, APITimeoutError, InternalServerError)
_MAX_ATTEMPTS = 4
_INITIAL_BACKOFF_SECONDS = 2.0
_EMBED_BATCH_SIZE = 128


async def with_retries[T](operation: Callable[[], Awaitable[T]]) -> T:
    delay = _INITIAL_BACKOFF_SECONDS
    for attempt in range(_MAX_ATTEMPTS):
        try:
            return await operation()
        except _RETRYABLE_ERRORS:
            if attempt == _MAX_ATTEMPTS - 1:
                raise
            await asyncio.sleep(delay)
            delay *= 2
    raise AssertionError("unreachable")


async def gather_bounded[T, R](
    items: list[T],
    limit: int,
    operation: Callable[[T], Awaitable[R]],
    on_result: Callable[[T, R], None] | None = None,
) -> list[R]:
    semaphore = asyncio.Semaphore(max(1, limit))
    results: list[R | None] = [None] * len(items)

    async def run(index: int, item: T) -> None:
        async with semaphore:
            outcome = await operation(item)
        results[index] = outcome
        if on_result:
            on_result(item, outcome)

    await asyncio.gather(*(run(index, item) for index, item in enumerate(items)))
    return [result for result in results]  # type: ignore[misc]


async def embed_texts(client: AsyncOpenAI, model: str, texts: list[str]) -> list[list[float]]:
    vectors: list[list[float]] = []
    for start in range(0, len(texts), _EMBED_BATCH_SIZE):
        batch = texts[start : start + _EMBED_BATCH_SIZE]
        response = await with_retries(
            lambda b=batch: client.embeddings.create(model=model, input=b)
        )
        vectors.extend(item.embedding for item in response.data)
    return vectors


def get_embedding_client() -> AsyncOpenAI:
    global _client
    if _client is None:
        _client = AsyncOpenAI(
            api_key=os.getenv("OPENAI_API_KEY", ""),
            base_url=os.getenv("OPENAI_BASE_URL") or None,
        )
    return _client


@dataclass(frozen=True)
class LlmBackend:
    client: AsyncOpenAI
    provider: LlmProvider


def get_llm_backend(session_id: str | None = None) -> LlmBackend:
    credentials = resolve(session_id)
    key = (credentials.base_url, credentials.api_key)
    if key not in _slot_clients:
        _slot_clients[key] = AsyncOpenAI(
            api_key=credentials.api_key or "ollama",
            base_url=credentials.base_url or None,
        )
    return LlmBackend(client=_slot_clients[key], provider=credentials.provider)


def extraction_config(session_id: str | None = None) -> PipelineConfig:
    config = get_config()
    if not session_id:
        return config
    model = resolve(session_id).model
    return config.model_copy(update={"model": model, "reasoning_model": model})


def _require_all_keys(node: dict[str, Any]) -> None:
    if node.get("type") == "object" and "properties" in node:
        node["required"] = list(node["properties"].keys())
        node.setdefault("additionalProperties", False)
    for child in node.get("properties", {}).values():
        _require_all_keys(child)
    for key in ("items", "prefixItems", "anyOf", "allOf", "oneOf"):
        value = node.get(key)
        if isinstance(value, list):
            for child in value:
                _require_all_keys(child)
        elif isinstance(value, dict):
            _require_all_keys(value)


def _grammar_schema(response_model: type[BaseModel]) -> dict[str, Any]:
    schema = copy.deepcopy(response_model.model_json_schema())
    for definition in schema.get("$defs", {}).values():
        _require_all_keys(definition)
    _require_all_keys(schema)
    return schema


async def _guided_structured[T: BaseModel](
    client: AsyncOpenAI,
    model: str,
    messages: list[dict[str, Any]],
    response_model: type[T],
    temperature: float,
) -> T | None:
    response_format = {
        "type": "json_schema",
        "json_schema": {"name": response_model.__name__, "schema": _grammar_schema(response_model)},
    }

    async def complete(msgs: list[dict[str, Any]], temp: float) -> str:
        response = await with_retries(
            lambda: client.chat.completions.create(
                model=model,
                messages=msgs,
                response_format=response_format,
                temperature=temp,
            )
        )
        return response.choices[0].message.content or "{}"

    raw = ""
    try:
        raw = await complete(messages, temperature)
        return response_model.model_validate(json.loads(raw))
    except (json.JSONDecodeError, ValidationError) as exc:
        repair = messages + [
            {"role": "assistant", "content": raw},
            {
                "role": "user",
                "content": (
                    f"Your response failed schema validation: {exc}. "
                    "Return only the corrected JSON."
                ),
            },
        ]
        try:
            raw = await complete(repair, 0.0)
            return response_model.model_validate(json.loads(raw))
        except Exception:
            return None


async def structured_completion[T: BaseModel](
    backend: LlmBackend,
    model: str,
    messages: list[dict[str, Any]],
    response_model: type[T],
    temperature: float = 0.0,
) -> T | None:
    if backend.provider is LlmProvider.LOCAL:
        return await _guided_structured(
            backend.client, model, messages, response_model, temperature
        )
    kwargs: dict[str, Any] = {} if is_reasoning_model(model) else {"temperature": temperature}
    response = await with_retries(
        lambda: backend.client.beta.chat.completions.parse(
            model=model,
            messages=messages,
            response_format=response_model,
            **kwargs,
        )
    )
    return response.choices[0].message.parsed
