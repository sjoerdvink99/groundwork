import uuid
from datetime import date

from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.entities import ToulminGraphData
from groundwork.repositories.views.argument_graph import ArgumentGraphRepository


class AnalysisService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_argument_graph(
        self, corpus_id: uuid.UUID, as_of: date | None = None
    ) -> ToulminGraphData:
        return await ArgumentGraphRepository(self._session).get(corpus_id, as_of=as_of)
