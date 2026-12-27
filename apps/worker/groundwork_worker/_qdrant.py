import os

import httpx
from qdrant_client import AsyncQdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    FilterSelector,
    MatchAny,
    MatchValue,
    PayloadSchemaType,
    Record,
    VectorParams,
)

_client: AsyncQdrantClient | None = None

COMPONENTS_COLLECTION = os.getenv("QDRANT_COMPONENTS_COLLECTION", "groundwork_components")


def get_qdrant_client() -> AsyncQdrantClient:
    global _client
    if _client is None:
        _client = AsyncQdrantClient(
            url=os.getenv("QDRANT_URL", "http://localhost:6333"),
            limits=httpx.Limits(max_keepalive_connections=0),
        )
    return _client


async def scroll_components(corpus_id: str, component_type: str) -> list[Record]:
    client = get_qdrant_client()
    scroll_filter = Filter(
        must=[
            FieldCondition(key="corpus_id", match=MatchValue(value=corpus_id)),
            FieldCondition(key="component_type", match=MatchValue(value=component_type)),
        ]
    )
    points: list[Record] = []
    offset = None
    while True:
        batch, offset = await client.scroll(
            collection_name=COMPONENTS_COLLECTION,
            scroll_filter=scroll_filter,
            with_vectors=True,
            with_payload=True,
            limit=1000,
            offset=offset,
        )
        points.extend(batch)
        if offset is None:
            return points


async def delete_document_components(document_id: str, kept_argument_ids: list[str]) -> None:
    client = get_qdrant_client()
    if not await client.collection_exists(COMPONENTS_COLLECTION):
        return
    by_document = FieldCondition(key="document_id", match=MatchValue(value=document_id))
    by_kept_argument = FieldCondition(key="argument_id", match=MatchAny(any=kept_argument_ids))
    await client.delete(
        collection_name=COMPONENTS_COLLECTION,
        points_selector=FilterSelector(
            filter=Filter(
                must=[by_document], must_not=[by_kept_argument] if kept_argument_ids else []
            )
        ),
    )


async def merge_argument_components(
    duplicate_id: str, survivor_id: str, retired_component_ids: list[str]
) -> None:
    client = get_qdrant_client()
    if retired_component_ids:
        await client.delete(
            collection_name=COMPONENTS_COLLECTION, points_selector=[*retired_component_ids]
        )
    by_argument = FieldCondition(key="argument_id", match=MatchValue(value=duplicate_id))
    await client.set_payload(
        collection_name=COMPONENTS_COLLECTION,
        payload={"argument_id": survivor_id},
        points=Filter(must=[by_argument]),
    )


async def ensure_collections() -> None:
    client = get_qdrant_client()
    dim = int(os.getenv("QDRANT_EMBEDDING_DIM", "768"))
    existing = {c.name for c in (await client.get_collections()).collections}

    if COMPONENTS_COLLECTION in existing:
        return

    await client.create_collection(
        collection_name=COMPONENTS_COLLECTION,
        vectors_config=VectorParams(size=dim, distance=Distance.COSINE),
    )
    await client.create_payload_index(
        collection_name=COMPONENTS_COLLECTION,
        field_name="publication_year",
        field_schema=PayloadSchemaType.INTEGER,
    )
    await client.create_payload_index(
        collection_name=COMPONENTS_COLLECTION,
        field_name="corpus_id",
        field_schema=PayloadSchemaType.KEYWORD,
    )
    await client.create_payload_index(
        collection_name=COMPONENTS_COLLECTION,
        field_name="component_type",
        field_schema=PayloadSchemaType.KEYWORD,
    )
