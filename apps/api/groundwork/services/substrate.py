import math
import uuid
from typing import Any

from groundwork_shared.grammar import NodeKind
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.substrate import (
    LocateKind,
    LocateNeighbor,
    LocatePlacement,
    LocateRequest,
    LocateResponse,
    SpaceId,
)
from groundwork.infrastructure.embeddings import embed_texts
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.repositories.substrate import ComponentPoint, SubstrateRepository

COMPONENT_TYPES_BY_KIND: dict[LocateKind, tuple[str, ...]] = {
    "claim": ("claim",),
    "evidence": ("grounds", "backing"),
    "warrant": ("warrant",),
    "qualifier": ("qualifier",),
    "rebuttal": ("rebuttal",),
}

SPACE_BY_KIND: dict[LocateKind, SpaceId] = {
    "claim": "claims",
    "evidence": "evidence",
    "warrant": "warrants",
    "qualifier": "qualifiers",
    "rebuttal": "qualifiers",
}

_LOCATED_AS: dict[NodeKind, LocateKind] = {
    NodeKind(component_type): kind
    for kind, component_types in COMPONENT_TYPES_BY_KIND.items()
    for component_type in component_types
}

_SEARCH_LIMIT = 8
_MAX_NEIGHBORS = 5
_SOFTMAX_TEMP = 0.08
_NEIGHBOR_ABS_FLOOR = 0.45
_NEIGHBOR_REL_BAND = 0.18
_NEIGHBOR_PREVIEW = 200


def softmax_weights(similarities: list[float], temperature: float = _SOFTMAX_TEMP) -> list[float]:
    if not similarities:
        return []
    top = max(similarities)
    exps = [math.exp((s - top) / temperature) for s in similarities]
    total = sum(exps)
    if total <= 0.0:
        uniform = 1.0 / len(similarities)
        return [uniform] * len(similarities)
    return [e / total for e in exps]


def weighted_centroid(points: list[tuple[float, float, float]]) -> tuple[float, float] | None:
    if not points:
        return None
    weights = softmax_weights([s for _, _, s in points])
    x = sum(px * w for (px, _, _), w in zip(points, weights))
    y = sum(py * w for (_, py, _), w in zip(points, weights))
    return x, y


def _centroid(weighted: list[tuple[ComponentPoint, float]]) -> tuple[float, float] | None:
    return weighted_centroid([(p.x, p.y, similarity) for p, similarity in weighted])


def salient_neighbors(
    weighted: list[tuple[ComponentPoint, float]],
) -> list[tuple[ComponentPoint, float]]:
    if not weighted:
        return []
    ranked = sorted(weighted, key=lambda pw: pw[1], reverse=True)
    floor = max(_NEIGHBOR_ABS_FLOOR, ranked[0][1] - _NEIGHBOR_REL_BAND)
    kept = [ranked[0]]
    kept.extend((point, sim) for point, sim in ranked[1:] if sim >= floor)
    return kept[:_MAX_NEIGHBORS]


def _neighbor(point: ComponentPoint, similarity: float) -> LocateNeighbor:
    return LocateNeighbor(
        component_id=str(point.id),
        argument_id=str(point.argument_id),
        component_type=point.component_type,
        text=point.text[:_NEIGHBOR_PREVIEW],
        similarity=round(similarity, 3),
    )


class SubstrateService:
    def __init__(self, session: AsyncSession, embedding_repo: EmbeddingRepository) -> None:
        self._repo = SubstrateRepository(session)
        self._embedding_repo = embedding_repo

    async def _retrieve_hits(
        self, corpus_id: uuid.UUID, kind: LocateKind, vector: list[float]
    ) -> list[dict[str, Any]]:
        return await self._embedding_repo.search_components(
            vector=vector,
            corpus_id=corpus_id,
            component_types=list(COMPONENT_TYPES_BY_KIND[kind]),
            limit=_SEARCH_LIMIT,
            score_threshold=0.0,
        )

    async def _weighted_points(
        self, corpus_id: uuid.UUID, kind: LocateKind, vector: list[float]
    ) -> list[tuple[ComponentPoint, float]]:
        similarity_by_component: dict[uuid.UUID, float] = {}
        for hit in await self._retrieve_hits(corpus_id, kind, vector):
            try:
                component_id = uuid.UUID(str(hit["id"]))
            except (KeyError, ValueError):
                continue
            score = float(hit.get("score") or 0.0)
            similarity_by_component[component_id] = max(
                similarity_by_component.get(component_id, 0.0), score
            )
        points = await self._repo.component_points(
            list(similarity_by_component), COMPONENT_TYPES_BY_KIND[kind]
        )
        return [(p, similarity_by_component.get(p.id, 0.0)) for p in points]

    async def place(
        self, corpus_id: uuid.UUID, kind: NodeKind, vector: list[float]
    ) -> tuple[float, float] | None:
        weighted = await self._weighted_points(corpus_id, _LOCATED_AS[kind], vector)
        return _centroid(weighted)

    async def locate(self, corpus_id: uuid.UUID, request: LocateRequest) -> LocateResponse:
        items = [i for i in request.items if i.text.strip()]
        if not items:
            return LocateResponse(placements=[])

        vectors = await embed_texts([i.text for i in items])

        placements: list[LocatePlacement] = []
        for item, vector in zip(items, vectors):
            weighted = await self._weighted_points(corpus_id, item.kind, vector)
            space: SpaceId = SPACE_BY_KIND[item.kind]

            centroid = _centroid(weighted)
            if centroid is None:
                continue

            placements.append(
                LocatePlacement(
                    id=item.id,
                    space=space,
                    x=round(centroid[0], 4),
                    y=round(centroid[1], 4),
                    neighbors=[_neighbor(p, w) for p, w in salient_neighbors(weighted)],
                )
            )

        return LocateResponse(placements=placements)
