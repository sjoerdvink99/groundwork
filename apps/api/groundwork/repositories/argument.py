import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from groundwork.repositories.models import ArgumentModel, SegmentModel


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
            .outerjoin(SegmentModel, ArgumentModel.segment_id == SegmentModel.id)
            .order_by(SegmentModel.ordinal, ArgumentModel.id)
        )
        return list(result.scalars().all())
