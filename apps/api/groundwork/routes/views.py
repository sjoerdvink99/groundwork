import uuid
from datetime import date

from fastapi import APIRouter, Query

from groundwork.deps import DbSession
from groundwork.domain.entities import ToulminGraphData
from groundwork.services.analysis import AnalysisService

router = APIRouter(prefix="/corpora", tags=["views"])


@router.get("/{corpus_id}/views/argument-graph", response_model=ToulminGraphData)
async def get_argument_graph(
    corpus_id: uuid.UUID,
    db: DbSession,
    as_of: date | None = Query(default=None),
) -> ToulminGraphData:
    service = AnalysisService(db)
    return await service.get_argument_graph(corpus_id, as_of=as_of)
