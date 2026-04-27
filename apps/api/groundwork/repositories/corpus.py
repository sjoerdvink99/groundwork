import uuid

from groundwork_shared.entities import CorpusContext
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.repositories.models import CorpusModel


class CorpusRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(
        self, name: str, description: str, tags: list[str], context: CorpusContext | None = None
    ) -> CorpusModel:
        corpus = CorpusModel(
            name=name,
            description=description,
            tags=tags,
            context=context.model_dump() if context else None,
        )
        self._session.add(corpus)
        await self._session.flush()
        await self._session.refresh(corpus)
        return corpus

    async def update_context(
        self, corpus_id: uuid.UUID, context: CorpusContext | None
    ) -> CorpusModel | None:
        corpus = await self.get_by_id(corpus_id)
        if not corpus:
            return None
        corpus.context = context.model_dump() if context else None
        await self._session.flush()
        await self._session.refresh(corpus)
        return corpus

    async def get_by_id(self, corpus_id: uuid.UUID) -> CorpusModel | None:
        result = await self._session.execute(select(CorpusModel).where(CorpusModel.id == corpus_id))
        return result.scalar_one_or_none()

    async def list_all(self) -> list[CorpusModel]:
        result = await self._session.execute(
            select(CorpusModel).order_by(CorpusModel.created_at.desc())
        )
        return list(result.scalars().all())

    async def delete(self, corpus_id: uuid.UUID) -> None:
        corpus = await self.get_by_id(corpus_id)
        if corpus:
            await self._session.delete(corpus)
            await self._session.flush()

    async def get_with_counts(self, corpus_id: uuid.UUID) -> tuple[CorpusModel, int, int] | None:
        from groundwork.repositories.models import ArgumentModel, DocumentModel

        result = await self._session.execute(
            select(
                CorpusModel,
                func.count(func.distinct(DocumentModel.id)).label("doc_count"),
                func.count(func.distinct(ArgumentModel.id)).label("arg_count"),
            )
            .outerjoin(DocumentModel, DocumentModel.corpus_id == CorpusModel.id)
            .outerjoin(ArgumentModel, ArgumentModel.corpus_id == CorpusModel.id)
            .where(CorpusModel.id == corpus_id)
            .group_by(CorpusModel.id)
        )
        row = result.one_or_none()
        if not row:
            return None
        return row[0], row[1], row[2]

    async def list_all_with_counts(self) -> list[tuple[CorpusModel, int, int]]:
        from groundwork.repositories.models import ArgumentModel, DocumentModel

        result = await self._session.execute(
            select(
                CorpusModel,
                func.count(func.distinct(DocumentModel.id)).label("doc_count"),
                func.count(func.distinct(ArgumentModel.id)).label("arg_count"),
            )
            .outerjoin(DocumentModel, DocumentModel.corpus_id == CorpusModel.id)
            .outerjoin(ArgumentModel, ArgumentModel.corpus_id == CorpusModel.id)
            .group_by(CorpusModel.id)
            .order_by(CorpusModel.created_at.desc())
        )
        return [(row[0], row[1], row[2]) for row in result.all()]
