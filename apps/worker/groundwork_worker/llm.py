import asyncio
import os
from collections.abc import Awaitable, Callable

from groundwork_shared.llm import BATCH, ChatModel, LlmMessage, ModelPool
from openai import AsyncOpenAI

from groundwork_worker.config import get_config
from groundwork_worker.credentials import env_endpoint, resolve

_embedding_client: AsyncOpenAI | None = None
_pool = ModelPool(BATCH)

_EMBED_BATCH_SIZE = 128


async def gather_bounded[T, R](
    items: list[T],
    limit: int,
    operation: Callable[[T], Awaitable[R]],
    on_result: Callable[[T, R], None] | None = None,
) -> list[R]:
    semaphore = asyncio.Semaphore(max(1, limit))

    async def run(item: T) -> R:
        async with semaphore:
            outcome = await operation(item)
        if on_result:
            on_result(item, outcome)
        return outcome

    return list(await asyncio.gather(*(run(item) for item in items)))


def extraction_model(session_id: str | None = None) -> ChatModel:
    return _pool.get(resolve(session_id) if session_id else env_endpoint())


def reasoning_model(session_id: str | None = None) -> ChatModel:
    if session_id:
        return extraction_model(session_id)
    return _pool.get(env_endpoint(get_config().reasoning_model))


def as_messages(prompt: dict[str, str], images: tuple[bytes, ...] = ()) -> list[LlmMessage]:
    return [
        LlmMessage("system", prompt["system"]),
        LlmMessage("user", prompt["user"], images),
    ]


def get_embedding_client() -> AsyncOpenAI:
    global _embedding_client
    if _embedding_client is None:
        _embedding_client = AsyncOpenAI(
            api_key=os.getenv("OPENAI_API_KEY", ""),
            base_url=os.getenv("OPENAI_BASE_URL") or None,
            max_retries=0,
        )
    return _embedding_client


async def embed_texts(client: AsyncOpenAI, model: str, texts: list[str]) -> list[list[float]]:
    vectors: list[list[float]] = []
    for start in range(0, len(texts), _EMBED_BATCH_SIZE):
        batch = texts[start : start + _EMBED_BATCH_SIZE]
        response = await BATCH.run(lambda b=batch: client.embeddings.create(model=model, input=b))
        vectors.extend(item.embedding for item in response.data)
    return vectors
