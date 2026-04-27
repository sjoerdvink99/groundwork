import uuid

from groundwork_shared.entities import CorpusContext
from groundwork_shared.models import CorpusModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession


async def load_corpus_context(session: AsyncSession, corpus_id: str) -> CorpusContext | None:
    result = await session.execute(
        select(CorpusModel.context).where(CorpusModel.id == uuid.UUID(corpus_id))
    )
    raw = result.scalar_one_or_none()
    return CorpusContext(**raw) if raw else None
