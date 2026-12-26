import uuid
from collections.abc import AsyncGenerator

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sse_starlette.sse import EventSourceResponse

from groundwork.deps import get_db, get_embedding_repo
from groundwork.domain.agent import EVENT_NAMES, AgentRequest
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.services.agent import agent_events

router = APIRouter(tags=["agent"])


@router.post("/corpora/{corpus_id}/agent")
async def agent(
    corpus_id: uuid.UUID,
    request: AgentRequest,
    db: AsyncSession = Depends(get_db),
    embedding_repo: EmbeddingRepository = Depends(get_embedding_repo),
) -> EventSourceResponse:
    async def frames() -> AsyncGenerator[dict[str, str], None]:
        async for event in agent_events(corpus_id, request, db, embedding_repo):
            yield {"event": EVENT_NAMES[type(event)], "data": event.model_dump_json()}

    return EventSourceResponse(frames(), sep="\n", headers={"X-Accel-Buffering": "no"})
