import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.deps import get_db
from groundwork.domain.entities import ToulminGraphData
from groundwork.services.analysis import AnalysisService

router = APIRouter(prefix="/corpora", tags=["views"])


@router.get("/{corpus_id}/views/argument-graph", response_model=ToulminGraphData)
async def get_argument_graph(
    corpus_id: uuid.UUID,
    as_of: date | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> ToulminGraphData:
    service = AnalysisService(db)
    return await service.get_argument_graph(corpus_id, as_of=as_of)
