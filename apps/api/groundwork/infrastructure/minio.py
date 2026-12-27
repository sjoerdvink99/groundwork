import asyncio

import boto3
from botocore.exceptions import ClientError

from groundwork.config import settings

_client = None


def get_minio_client():
    global _client
    if _client is None:
        protocol = "https" if settings.minio_secure else "http"
        _client = boto3.client(
            "s3",
            endpoint_url=f"{protocol}://{settings.minio_endpoint}",
            aws_access_key_id=settings.minio_access_key,
            aws_secret_access_key=settings.minio_secret_key,
        )
    return _client


async def ensure_bucket() -> None:
    client = get_minio_client()
    try:
        await asyncio.to_thread(client.head_bucket, Bucket=settings.minio_bucket)
    except ClientError:
        await asyncio.to_thread(client.create_bucket, Bucket=settings.minio_bucket)


async def read_object(key: str) -> bytes:
    def read() -> bytes:
        return get_minio_client().get_object(Bucket=settings.minio_bucket, Key=key)["Body"].read()

    return await asyncio.to_thread(read)
