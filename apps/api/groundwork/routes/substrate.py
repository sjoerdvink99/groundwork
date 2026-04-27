import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.deps import get_db, get_embedding_repo
from groundwork.domain.substrate import LocateRequest, LocateResponse
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.services.substrate import SubstrateService

router = APIRouter(prefix="/corpora", tags=["substrate"])


@router.post("/{corpus_id}/substrate/locate", response_model=LocateResponse)
async def locate_in_substrate(
    corpus_id: uuid.UUID,
    request: LocateRequest,
    db: AsyncSession = Depends(get_db),
    embedding_repo: EmbeddingRepository = Depends(get_embedding_repo),
) -> LocateResponse:
    return await SubstrateService(db, embedding_repo).locate(corpus_id, request)
