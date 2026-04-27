import uuid
from collections.abc import AsyncGenerator

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.responses import StreamingResponse

from groundwork.deps import get_db, get_embedding_repo
from groundwork.domain.agent import AgentRequest
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.services.agent import agent_stream

router = APIRouter(tags=["agent"])


@router.post("/corpora/{corpus_id}/agent")
async def agent(
    corpus_id: uuid.UUID,
    request: AgentRequest,
    db: AsyncSession = Depends(get_db),
    embedding_repo: EmbeddingRepository = Depends(get_embedding_repo),
) -> StreamingResponse:
    if not request.messages or not any(
        m.content.strip() for m in request.messages if m.role == "user"
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one user message is required.",
        )

    async def _generate() -> AsyncGenerator[str, None]:
        async for event in agent_stream(corpus_id, request, db, embedding_repo):
            yield event

    return StreamingResponse(
        _generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )
