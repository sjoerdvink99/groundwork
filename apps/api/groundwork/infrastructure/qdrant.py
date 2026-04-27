from qdrant_client import AsyncQdrantClient
from qdrant_client.models import Distance, PayloadSchemaType, VectorParams

from groundwork.config import settings

_client: AsyncQdrantClient | None = None


def get_qdrant_client() -> AsyncQdrantClient:
    global _client
    if _client is None:
        _client = AsyncQdrantClient(url=settings.qdrant_url, check_compatibility=False)
    return _client


async def ensure_collections() -> None:
    client = get_qdrant_client()
    existing = {c.name for c in (await client.get_collections()).collections}
    name = settings.qdrant_components_collection

    if name in existing:
        info = await client.get_collection(name)
        vectors = info.config.params.vectors
        current_dim = vectors.size if isinstance(vectors, VectorParams) else None
        if current_dim != settings.qdrant_embedding_dim:
            await client.delete_collection(name)
            existing.discard(name)

    if name not in existing:
        await client.create_collection(
            collection_name=name,
            vectors_config=VectorParams(
                size=settings.qdrant_embedding_dim,
                distance=Distance.COSINE,
            ),
        )
        await client.create_payload_index(
            collection_name=name,
            field_name="publication_year",
            field_schema=PayloadSchemaType.INTEGER,
        )
        await client.create_payload_index(
            collection_name=name,
            field_name="corpus_id",
            field_schema=PayloadSchemaType.KEYWORD,
        )
        await client.create_payload_index(
            collection_name=name,
            field_name="component_type",
            field_schema=PayloadSchemaType.KEYWORD,
        )


async def close_qdrant_client() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None
