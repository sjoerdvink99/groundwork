from fastapi import APIRouter, HTTPException

from groundwork.domain.draft import DraftRequest, DraftResult
from groundwork.services.draft import draft_authored_component

router = APIRouter(tags=["draft"])


@router.post("/draft")
async def draft(request: DraftRequest) -> DraftResult:
    text = await draft_authored_component(request)
    if not text:
        raise HTTPException(status_code=502, detail="Could not draft that component.")
    return DraftResult(draft=text)
