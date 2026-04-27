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
    ordered = sorted(scores, key=lambda cid: scores[cid], reverse=True)
    return [hits[cid] for cid in ordered[:limit]]


async def component_search(
    query: str,
    corpus_id: UUID,
    component_types: Sequence[SearchResultKind],
    embedding_repo: EmbeddingRepository,
    search_repo: SearchRepository,
    limit: int = 15,
) -> list[ComponentHit]:
    vector = await _embed_query(query)
    dense = await embedding_repo.search_components(
        vector=vector,
        corpus_id=corpus_id,
        component_types=list(component_types),
        limit=limit,
        score_threshold=settings.agent_vector_search_threshold,
    )
    if not dense:
        dense = await embedding_repo.search_components(
            vector=vector,
            corpus_id=corpus_id,
            component_types=list(component_types),
            limit=limit,
            score_threshold=0.0,
        )

    by_id: dict[UUID, ComponentHit] = {}
    dense_ranked: list[ComponentHit] = []
    for hit in dense:
        payload = hit.get("payload") or {}
        try:
            component = ComponentHit(
                component_id=UUID(str(hit["id"])),
                argument_id=UUID(payload["argument_id"]),
                component_type=payload["component_type"],
                text="",
            )
        except (ValueError, KeyError):
            continue
        by_id[component.component_id] = component
        dense_ranked.append(component)

    lexical = await search_repo.rank_components(corpus_id, query, component_types, limit)
    for hit in lexical:
        by_id.setdefault(hit.component_id, hit)

    fused = _fuse([dense_ranked, lexical], limit)
    return [by_id[hit.component_id] for hit in fused]


async def semantic_search(
    query: str,
    corpus_id: UUID,
    embedding_repo: EmbeddingRepository,
    limit: int = 15,
) -> list[UUID]:
    client = get_openai_client()
    emb = await client.embeddings.create(model=settings.openai_embedding_model, input=query)
    vector = emb.data[0].embedding

    hits = await embedding_repo.search_similar_claims(
        vector=vector,
        corpus_id=corpus_id,
        limit=limit,
        score_threshold=settings.agent_vector_search_threshold,
    )
    if not hits:
        hits = await embedding_repo.search_similar_claims(
            vector=vector,
            corpus_id=corpus_id,
            limit=limit,
            score_threshold=0.0,
        )

    seen: set[UUID] = set()
    result: list[UUID] = []
    for h in hits:
        if not h.get("payload"):
            continue
        try:
            arg_id = UUID(h["payload"]["argument_id"])
        except (ValueError, KeyError):
            continue
        if arg_id not in seen:
            seen.add(arg_id)
            result.append(arg_id)
    return result
