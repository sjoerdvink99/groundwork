import uuid

from fastapi import APIRouter

from groundwork.agents.hypothesis import reweigh
from groundwork.domain.hypothesis import ReweighRequest, ReweighResponse

router = APIRouter(tags=["hypothesis"])


@router.post("/corpora/{corpus_id}/hypothesis/reweigh")
async def reweigh_hypotheses(
    corpus_id: uuid.UUID,
    request: ReweighRequest,
) -> ReweighResponse:
    return reweigh(request)
