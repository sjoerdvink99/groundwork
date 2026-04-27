import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.repositories.models import PipelineRunModel


class PipelineRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create_run(self, corpus_id: uuid.UUID, total_documents: int) -> PipelineRunModel:
        run = PipelineRunModel(corpus_id=corpus_id, total_documents=total_documents)
        self._session.add(run)
        await self._session.flush()
        await self._session.refresh(run)
        return run

    async def get_run(self, run_id: uuid.UUID) -> PipelineRunModel | None:
        result = await self._session.execute(
            select(PipelineRunModel).where(PipelineRunModel.id == run_id)
        )
        return result.scalar_one_or_none()

    async def latest_run(self, corpus_id: uuid.UUID) -> PipelineRunModel | None:
        result = await self._session.execute(
            select(PipelineRunModel)
            .where(PipelineRunModel.corpus_id == corpus_id)
            .order_by(PipelineRunModel.started_at.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()
