from fastapi import APIRouter, HTTPException

from groundwork.domain.gist import GistRequest, GistResult
from groundwork.services.gist import summarize_group

router = APIRouter(tags=["gist"])


@router.post("/gist")
async def gist(request: GistRequest) -> GistResult:
    summary = await summarize_group(request.label, request.texts)
    if not summary:
        raise HTTPException(status_code=502, detail="Could not summarize these components.")
    return GistResult(gist=summary)
