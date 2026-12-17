import uuid

from fastapi import APIRouter

from groundwork.deps import DbSession
from groundwork.domain.search import SearchResponse
from groundwork.repositories.search import SearchRepository
from groundwork.services.search import keyword_search

router = APIRouter(prefix="/corpora", tags=["search"])


@router.get("/{corpus_id}/search", response_model=SearchResponse)
async def search_corpus(
    corpus_id: uuid.UUID,
    db: DbSession,
    q: str = "",
) -> SearchResponse:
    repo = SearchRepository(db)
    return await keyword_search(corpus_id, q, repo)
