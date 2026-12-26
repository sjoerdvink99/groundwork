from collections.abc import Collection

import httpx
from openai import AsyncOpenAI

from groundwork_shared.enums import LlmProvider
from groundwork_shared.llm.claude import ClaudeChatModel
from groundwork_shared.llm.endpoint import LlmEndpoint
from groundwork_shared.llm.model import ChatModel
from groundwork_shared.llm.openai import OpenAIChatModel
from groundwork_shared.llm.retry import RetryPolicy

_CLAUDE_CONCURRENCY = 6
_KEYLESS = "ollama"


def build_model(
    endpoint: LlmEndpoint, retry: RetryPolicy, timeout_seconds: float = 300.0
) -> ChatModel:
    if endpoint.provider is LlmProvider.CLAUDE:
        return ClaudeChatModel(endpoint.model, retry, _CLAUDE_CONCURRENCY)
    client = AsyncOpenAI(
        api_key=endpoint.api_key or _KEYLESS,
        base_url=endpoint.base_url or None,
        timeout=httpx.Timeout(timeout_seconds, connect=10.0),
        max_retries=0,
    )
    return OpenAIChatModel(endpoint, client, retry)


class ModelPool:
    def __init__(self, retry: RetryPolicy) -> None:
        self._retry = retry
        self._models: dict[LlmEndpoint, ChatModel] = {}

    def get(self, endpoint: LlmEndpoint) -> ChatModel:
        if endpoint not in self._models:
            self._models[endpoint] = build_model(endpoint, self._retry)
        return self._models[endpoint]

    async def retain(self, live: Collection[LlmEndpoint]) -> None:
        for endpoint in [held for held in self._models if held not in live]:
            await self._models.pop(endpoint).close()
