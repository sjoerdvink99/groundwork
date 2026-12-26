import httpx
from openai import AsyncOpenAI

from groundwork.config import settings

_TIMEOUT = httpx.Timeout(300.0, connect=10.0)

_client: AsyncOpenAI | None = None


def get_embedding_client() -> AsyncOpenAI:
    global _client
    if _client is None:
        _client = AsyncOpenAI(
            api_key=settings.openai_api_key or "ollama",
            base_url=settings.openai_base_url or None,
            timeout=_TIMEOUT,
            max_retries=0,
        )
    return _client


async def embed_texts(texts: list[str]) -> list[list[float]]:
    response = await get_embedding_client().embeddings.create(
        model=settings.openai_embedding_model, input=texts
    )
    return [item.embedding for item in response.data]
