import uuid
from collections.abc import Sequence
from typing import Any

from qdrant_client.models import (
    FieldCondition,
    Filter,
    FilterSelector,
    MatchAny,
    MatchValue,
    PointStruct,
)

from groundwork.config import settings
from groundwork.infrastructure.qdrant import get_qdrant_client


class EmbeddingRepository:
    async def search_components(
        self,
        vector: list[float],
        corpus_id: uuid.UUID,
        component_types: Sequence[str],
        limit: int,
        score_threshold: float,
    ) -> list[dict[str, Any]]:
        response = await get_qdrant_client().query_points(
            collection_name=settings.qdrant_components_collection,
            query=vector,
            query_filter=Filter(
                must=[
                    FieldCondition(key="corpus_id", match=MatchValue(value=str(corpus_id))),
                    FieldCondition(key="component_type", match=MatchAny(any=list(component_types))),
                ]
            ),
            limit=limit,
            score_threshold=score_threshold,
            with_payload=True,
        )
        return [{"id": r.id, "score": r.score, "payload": r.payload} for r in response.points]

    async def index(
        self, component_id: uuid.UUID, vector: list[float], payload: dict[str, Any]
    ) -> None:
        await get_qdrant_client().upsert(
            collection_name=settings.qdrant_components_collection,
            points=[PointStruct(id=str(component_id), vector=vector, payload=payload)],
        )

    async def delete_components(self, component_ids: Sequence[uuid.UUID]) -> None:
        await get_qdrant_client().delete(
            collection_name=settings.qdrant_components_collection,
            points_selector=[str(component_id) for component_id in component_ids],
        )

    async def delete_document(self, document_id: uuid.UUID) -> None:
        await self._delete_where("document_id", document_id)

    async def delete_corpus(self, corpus_id: uuid.UUID) -> None:
        await self._delete_where("corpus_id", corpus_id)

    async def _delete_where(self, key: str, value: uuid.UUID) -> None:
        client = get_qdrant_client()
        if not await client.collection_exists(settings.qdrant_components_collection):
            return
        await client.delete(
            collection_name=settings.qdrant_components_collection,
            points_selector=FilterSelector(
                filter=Filter(must=[FieldCondition(key=key, match=MatchValue(value=str(value)))])
            ),
        )
