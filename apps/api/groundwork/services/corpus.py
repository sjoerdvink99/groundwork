import uuid

from groundwork_shared.entities import CorpusContext
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.entities import CorpusCreate, CorpusRead
from groundwork.repositories.corpus import CorpusRepository
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.repositories.models import CorpusModel


class CorpusService:
    def __init__(self, session: AsyncSession) -> None:
        self._repo = CorpusRepository(session)

    async def create(self, data: CorpusCreate) -> CorpusRead:
        corpus = await self._repo.create(data.name, data.description, data.tags, data.context)
        return CorpusRead(
            id=corpus.id,
            name=corpus.name,
            description=corpus.description,
            tags=corpus.tags,
            context=CorpusContext(**corpus.context) if corpus.context else None,
            created_at=corpus.created_at,
            document_count=0,
            argument_count=0,
        )

    async def update_context(
        self, corpus_id: uuid.UUID, context: CorpusContext | None
    ) -> CorpusRead | None:
        corpus = await self._repo.update_context(corpus_id, context)
        if not corpus:
            return None
        row = await self._repo.get_with_counts(corpus_id)
        if not row:
            return None
        corpus, doc_count, arg_count = row
        return self._to_read(corpus, doc_count, arg_count)

    async def get(self, corpus_id: uuid.UUID) -> CorpusRead | None:
        row = await self._repo.get_with_counts(corpus_id)
        if not row:
            return None
        corpus, doc_count, arg_count = row
        return self._to_read(corpus, doc_count, arg_count)

    async def list_all(self) -> list[CorpusRead]:
        rows = await self._repo.list_all_with_counts()
        return [
            self._to_read(corpus, doc_count, arg_count) for corpus, doc_count, arg_count in rows
        ]

    async def delete(self, corpus_id: uuid.UUID) -> bool:
        corpus = await self._repo.get_by_id(corpus_id)
        if not corpus:
            return False
        await self._repo.delete(corpus_id)
        await EmbeddingRepository().delete_corpus(corpus_id)
        return True

    def _to_read(self, corpus: CorpusModel, doc_count: int, arg_count: int) -> CorpusRead:
        return CorpusRead(
            id=corpus.id,
            name=corpus.name,
            description=corpus.description,
            tags=corpus.tags,
            context=CorpusContext(**corpus.context) if corpus.context else None,
            created_at=corpus.created_at,
            document_count=doc_count,
            argument_count=arg_count,
        )
