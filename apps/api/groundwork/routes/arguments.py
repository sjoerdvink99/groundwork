import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.deps import get_db
from groundwork.domain.entities import ArgumentDetail
from groundwork.services.argument import ArgumentService

router = APIRouter(tags=["arguments"])


@router.get("/arguments/{argument_id}", response_model=ArgumentDetail)
async def get_argument(
    argument_id: uuid.UUID, db: AsyncSession = Depends(get_db)
) -> ArgumentDetail:
    service = ArgumentService(db)
    detail = await service.get_detail(argument_id)
    if not detail:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Argument not found")
    return detail
