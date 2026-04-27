from fastapi import APIRouter, HTTPException, Request, Response, status
from groundwork_shared.enums import LlmSlot

from groundwork.deps import LLM_SESSION_COOKIE
from groundwork.domain.llm_session import LlmSessionStatus, SlotRequest
from groundwork.infrastructure.llm_session import get_session
from groundwork.services.llm_session import (
    apply_slot,
    clear_slot,
    close_session,
    session_status,
)

router = APIRouter(tags=["llm-session"])

_COOKIE_PATH = "/api"


def _set_cookie(response: Response, request: Request, session_id: str) -> None:
    response.set_cookie(
        LLM_SESSION_COOKIE,
        session_id,
        httponly=True,
        samesite="strict",
        secure=request.url.scheme == "https",
        path=_COOKIE_PATH,
    )


@router.get("/llm-session")
async def read_llm_session(request: Request) -> LlmSessionStatus:
    return session_status(get_session(request.cookies.get(LLM_SESSION_COOKIE)))


@router.put("/llm-session/{slot}")
async def configure_llm_slot(
    slot: LlmSlot, payload: SlotRequest, request: Request, response: Response
) -> LlmSessionStatus:
    result = await apply_slot(request.cookies.get(LLM_SESSION_COOKIE), slot, payload)
    if isinstance(result, str):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=result)
    session_id, session = result
    _set_cookie(response, request, session_id)
    return session


@router.delete("/llm-session/{slot}")
async def reset_llm_slot(slot: LlmSlot, request: Request) -> LlmSessionStatus:
    return await clear_slot(request.cookies.get(LLM_SESSION_COOKIE), slot)


@router.delete("/llm-session")
async def end_llm_session(request: Request, response: Response) -> LlmSessionStatus:
    await close_session(request.cookies.get(LLM_SESSION_COOKIE))
    response.delete_cookie(LLM_SESSION_COOKIE, path=_COOKIE_PATH)
    return session_status(None)
