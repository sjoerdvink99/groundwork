import uuid

from fastapi import APIRouter, Depends

from groundwork.deps import get_embedding_repo
from groundwork.domain.command import CommandRequest, CommandResult
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.services.command import run_command

router = APIRouter(tags=["command"])


@router.post("/corpora/{corpus_id}/command")
async def command(
    corpus_id: uuid.UUID,
    request: CommandRequest,
    embedding_repo: EmbeddingRepository = Depends(get_embedding_repo),
) -> CommandResult:
    return await run_command(corpus_id, request.utterance, embedding_repo)
