import uuid
from collections.abc import Sequence
from datetime import date
from typing import Any, Literal

from qdrant_client.models import (
    DatetimeRange,
    FieldCondition,
    Filter,
    MatchAny,
    MatchValue,
    PointStruct,
)

from groundwork.config import settings
from groundwork.infrastructure.qdrant import get_qdrant_client


class EmbeddingRepository:
    async def upsert_component(
        self,
        component_id: uuid.UUID,
        vector: list[float],
        payload: dict[str, Any],
    ) -> None:
        client = get_qdrant_client()
        await client.upsert(
            collection_name=settings.qdrant_components_collection,
            points=[PointStruct(id=str(component_id), vector=vector, payload=payload)],
        )

    def _build_temporal_filter(
        self,
        corpus_id: uuid.UUID,
        temporal_mode: Literal["current", "historical", "all"],
        as_of_date: date | None,
        component_types: Sequence[str] | None = None,
    ) -> Filter:
        must: list = [FieldCondition(key="corpus_id", match=MatchValue(value=str(corpus_id)))]

        if component_types:
            must.append(
                FieldCondition(key="component_type", match=MatchAny(any=list(component_types)))
            )

        if temporal_mode == "current" and as_of_date is None:
            as_of_date = date.today()

        if as_of_date is not None:
            must.append(
                FieldCondition(
                    key="valid_until",
                    range=DatetimeRange(gte=as_of_date),
                )
            )

        return Filter(must=must)

    async def search_components(
        self,
        vector: list[float],
        corpus_id: uuid.UUID,
        component_types: Sequence[str] | None = None,
        limit: int = 10,
        score_threshold: float = 0.7,
        temporal_mode: Literal["current", "historical", "all"] = "all",
        as_of_date: date | None = None,
    ) -> list[dict[str, Any]]:
        client = get_qdrant_client()
        query_filter = self._build_temporal_filter(
            corpus_id, temporal_mode, as_of_date, component_types
        )
        response = await client.query_points(
            collection_name=settings.qdrant_components_collection,
            query=vector,
            query_filter=query_filter,
            limit=limit,
            score_threshold=score_threshold,
            with_payload=True,
        )
        return [{"id": r.id, "score": r.score, "payload": r.payload} for r in response.points]

    async def search_similar_claims(
        self,
        vector: list[float],
        corpus_id: uuid.UUID,
        limit: int = 10,
        score_threshold: float = 0.7,
        temporal_mode: Literal["current", "historical", "all"] = "all",
        as_of_date: date | None = None,
    ) -> list[dict[str, Any]]:
        return await self.search_components(
            vector, corpus_id, ["claim"], limit, score_threshold, temporal_mode, as_of_date
        )

    async def search_similar_warrants(
        self,
        vector: list[float],
        corpus_id: uuid.UUID,
        limit: int = 10,
        score_threshold: float = 0.7,
        temporal_mode: Literal["current", "historical", "all"] = "all",
        as_of_date: date | None = None,
    ) -> list[dict[str, Any]]:
        return await self.search_components(
            vector, corpus_id, ["warrant"], limit, score_threshold, temporal_mode, as_of_date
        )
