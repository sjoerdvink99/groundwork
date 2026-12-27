import uuid

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.repositories.models import (
    ArgumentModel,
    ClaimModel,
    DocumentBlockModel,
    DocumentModel,
    SegmentModel,
)


class DocumentRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(
        self,
        corpus_id: uuid.UUID,
        filename: str,
        title: str = "",
        authors: list[str] | None = None,
        year: int | None = None,
        doi: str | None = None,
        source_type: str = "",
        content_hash: str = "",
        storage_key: str = "",
        char_count: int = 0,
    ) -> DocumentModel:
        doc = DocumentModel(
            corpus_id=corpus_id,
            filename=filename,
            title=title,
            authors=authors or [],
            year=year,
            doi=doi,
            source_type=source_type,
            content_hash=content_hash,
            storage_key=storage_key,
            char_count=char_count,
        )
        self._session.add(doc)
        await self._session.flush()
        await self._session.refresh(doc)
        return doc

    async def get_by_id(self, document_id: uuid.UUID) -> DocumentModel | None:
        result = await self._session.execute(
            select(DocumentModel).where(DocumentModel.id == document_id)
        )
        return result.scalar_one_or_none()

    async def list_by_corpus(self, corpus_id: uuid.UUID) -> list[DocumentModel]:
        result = await self._session.execute(
            select(DocumentModel)
            .where(DocumentModel.corpus_id == corpus_id)
            .order_by(DocumentModel.created_at.desc())
        )
        return list(result.scalars().all())

    async def list_blocks(self, document_id: uuid.UUID) -> list[DocumentBlockModel]:
        result = await self._session.execute(
            select(DocumentBlockModel)
            .where(DocumentBlockModel.document_id == document_id)
            .order_by(DocumentBlockModel.ordinal)
        )
        return list(result.scalars().all())

    async def argument_spans(
        self, document_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[tuple[uuid.UUID, int, int]]]:
        if not document_ids:
            return {}
        start = func.coalesce(SegmentModel.char_start, ClaimModel.quote_start)
        end = func.coalesce(SegmentModel.char_end, ClaimModel.quote_end)
        result = await self._session.execute(
            select(
                ArgumentModel.document_id,
                ArgumentModel.id,
                start,
                end,
            )
            .outerjoin(SegmentModel, ArgumentModel.segment_id == SegmentModel.id)
            .outerjoin(ClaimModel, ClaimModel.argument_id == ArgumentModel.id)
            .where(ArgumentModel.document_id.in_(document_ids), start.is_not(None))
            .order_by(start, ArgumentModel.id)
        )
        spans: dict[uuid.UUID, list[tuple[uuid.UUID, int, int]]] = {}
        for document_id, argument_id, first, last in result.all():
            spans.setdefault(document_id, []).append((argument_id, first, last))
        return spans

    async def delete(self, document_id: uuid.UUID) -> None:
        await self._session.execute(delete(DocumentModel).where(DocumentModel.id == document_id))
