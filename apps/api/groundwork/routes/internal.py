import secrets

from fastapi import APIRouter, Header, HTTPException, status
from groundwork_shared.enums import LlmSlot
from pydantic import BaseModel

from groundwork.config import settings
from groundwork.infrastructure.llm_session import get_slot

router = APIRouter(tags=["internal"], include_in_schema=False)

WORKER_SECRET_HEADER = "x-worker-secret"


class SlotCredentials(BaseModel):
    provider: str
    base_url: str
    model: str
    api_key: str


def _authorize(presented: str | None) -> None:
    expected = settings.worker_internal_secret
    if not expected:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")
    if not presented or not secrets.compare_digest(presented, expected):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")


@router.get("/internal/llm-credentials/{slot}")
async def redeem_llm_credentials(
    slot: LlmSlot,
    session_id: str,
    x_worker_secret: str | None = Header(default=None),
) -> SlotCredentials:
    _authorize(x_worker_secret)
    config = get_slot(session_id, slot)
    return SlotCredentials(
        provider=config.provider.value,
        base_url=config.base_url,
        model=config.model,
        api_key=config.api_key,
    )
