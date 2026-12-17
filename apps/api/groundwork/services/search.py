from collections.abc import Sequence
from uuid import UUID

from groundwork.config import settings
from groundwork.domain.search import ComponentHit, SearchResponse, SearchResultKind
from groundwork.infrastructure.openai import get_openai_client
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.repositories.search import SearchRepository

_MIN_QUERY_LENGTH = 2


async def keyword_search(
    corpus_id: UUID,
    query: str,
    repo: SearchRepository,
    limit: int = 8,
) -> SearchResponse:
    stripped = query.strip()
    if len(stripped) < _MIN_QUERY_LENGTH:
        return SearchResponse(results=[])
    results = await repo.search(corpus_id, stripped, limit)
    return SearchResponse(results=results)


_RRF_K = 60


async def _embed_query(query: str) -> list[float]:
    client = get_openai_client()
    emb = await client.embeddings.create(model=settings.openai_embedding_model, input=query)
    return emb.data[0].embedding


def _fuse(ranked_lists: list[list[ComponentHit]], limit: int) -> list[ComponentHit]:
    scores: dict[UUID, float] = {}
    hits: dict[UUID, ComponentHit] = {}
    for ranked in ranked_lists:
        for rank, hit in enumerate(ranked, start=1):
            scores[hit.component_id] = scores.get(hit.component_id, 0.0) + 1.0 / (_RRF_K + rank)
            hits.setdefault(hit.component_id, hit)
    ordered = sorted(scores, key=lambda cid: (-scores[cid], cid))
    return [hits[cid] for cid in ordered[:limit]]


async def _dense_hits(
    query: str,
    corpus_id: UUID,
    component_types: Sequence[SearchResultKind],
    repo: EmbeddingRepository,
    limit: int,
) -> list[ComponentHit]:
    vector = await _embed_query(query)
    for threshold in (settings.agent_vector_search_threshold, 0.0):
        hits = await repo.search_components(vector, corpus_id, component_types, limit, threshold)
        if hits:
            return [
                ComponentHit(
                    component_id=UUID(str(hit["id"])),
                    argument_id=UUID(hit["payload"]["argument_id"]),
                    component_type=hit["payload"]["component_type"],
                    text="",
                )
                for hit in hits
            ]
    return []


async def component_search(
    query: str,
    corpus_id: UUID,
    component_types: Sequence[SearchResultKind],
    embedding_repo: EmbeddingRepository,
    search_repo: SearchRepository,
    limit: int = 15,
) -> list[ComponentHit]:
    dense = await _dense_hits(query, corpus_id, component_types, embedding_repo, limit)
    lexical = await search_repo.rank_components(corpus_id, query, component_types, limit)
    return _fuse([dense, lexical], limit)


async def semantic_search(
    query: str,
    corpus_id: UUID,
    embedding_repo: EmbeddingRepository,
    limit: int = 15,
) -> list[UUID]:
    hits = await _dense_hits(query, corpus_id, ("claim",), embedding_repo, limit)
    return list(dict.fromkeys(hit.argument_id for hit in hits))
