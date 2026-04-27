import uuid
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from groundwork.repositories.models import ArgumentModel, ClaimModel, SegmentModel


class ArgumentRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, argument_id: uuid.UUID) -> ArgumentModel | None:
        result = await self._session.execute(
            select(ArgumentModel)
            .where(ArgumentModel.id == argument_id)
            .options(
                selectinload(ArgumentModel.claims),
                selectinload(ArgumentModel.qualifiers),
                selectinload(ArgumentModel.grounds),
                selectinload(ArgumentModel.warrants),
                selectinload(ArgumentModel.backings),
                selectinload(ArgumentModel.rebuttals),
                selectinload(ArgumentModel.document),
                selectinload(ArgumentModel.segment),
            )
        )
        return result.scalar_one_or_none()

    async def list_by_document(self, document_id: uuid.UUID) -> list[ArgumentModel]:
        result = await self._session.execute(
            select(ArgumentModel)
            .where(ArgumentModel.document_id == document_id)
            .options(
                selectinload(ArgumentModel.claims),
                selectinload(ArgumentModel.grounds),
                selectinload(ArgumentModel.warrants),
                selectinload(ArgumentModel.backings),
                selectinload(ArgumentModel.qualifiers),
                selectinload(ArgumentModel.rebuttals),
                selectinload(ArgumentModel.segment),
            )
            .join(SegmentModel, ArgumentModel.segment_id == SegmentModel.id)
            .order_by(SegmentModel.ordinal)
        )
        return list(result.scalars().all())

    async def count_by_corpus(self, corpus_id: uuid.UUID) -> int:
        result = await self._session.execute(
            select(func.count()).where(ArgumentModel.corpus_id == corpus_id)
        )
        return result.scalar_one()

    async def claim_count_by_corpus(self, corpus_id: uuid.UUID) -> int:
        result = await self._session.execute(
            select(func.count())
            .select_from(ClaimModel)
            .join(ArgumentModel, ArgumentModel.id == ClaimModel.argument_id)
            .where(ArgumentModel.corpus_id == corpus_id)
        )
        return result.scalar_one()

    async def get_claim_texts_by_ids(self, argument_ids: list[UUID]) -> list[tuple[UUID, str]]:
        if not argument_ids:
            return []
        rows = (
            await self._session.execute(
                select(ClaimModel.argument_id, ClaimModel.text).where(
                    ClaimModel.argument_id.in_(argument_ids)
                )
            )
        ).all()
        return [(r[0], r[1]) for r in rows]
