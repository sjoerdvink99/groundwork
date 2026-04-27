import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.deps import get_db
from groundwork.domain.search import SearchResponse
from groundwork.repositories.search import SearchRepository
from groundwork.services.search import keyword_search

router = APIRouter(prefix="/corpora", tags=["search"])


@router.get("/{corpus_id}/search", response_model=SearchResponse)
async def search_corpus(
    corpus_id: uuid.UUID,
    q: str = "",
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    repo = SearchRepository(db)
    return await keyword_search(corpus_id, q, repo)
