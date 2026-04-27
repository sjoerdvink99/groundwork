import os

from qdrant_client import AsyncQdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    MatchValue,
    PayloadSchemaType,
    VectorParams,
)

_client: AsyncQdrantClient | None = None

COMPONENTS_COLLECTION = os.getenv("QDRANT_COMPONENTS_COLLECTION", "groundwork_components")


def get_qdrant_client() -> AsyncQdrantClient:
    global _client
    if _client is None:
        _client = AsyncQdrantClient(url=os.getenv("QDRANT_URL", "http://localhost:6333"))
    return _client


def component_filter(corpus_id: str, component_type: str) -> Filter:
    return Filter(
        must=[
            FieldCondition(key="corpus_id", match=MatchValue(value=corpus_id)),
            FieldCondition(key="component_type", match=MatchValue(value=component_type)),
        ]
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
