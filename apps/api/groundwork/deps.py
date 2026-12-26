from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.infrastructure.chat_models import active_llm_session_id, release_idle_models
from groundwork.infrastructure.database import async_session_factory
from groundwork.repositories.embedding import EmbeddingRepository

LLM_SESSION_COOKIE = "gw_llm"


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


DbSession = Annotated[AsyncSession, Depends(get_db, scope="function")]


def get_embedding_repo() -> EmbeddingRepository:
    return EmbeddingRepository()


async def bind_llm_session(request: Request) -> None:
    active_llm_session_id.set(request.cookies.get(LLM_SESSION_COOKIE))
    await release_idle_models()
