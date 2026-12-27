import asyncio
import os

import boto3

MINIO_BUCKET = os.getenv("MINIO_BUCKET", "groundwork")


def get_s3_client():
    return boto3.client(
        "s3",
        endpoint_url=f"http://{os.getenv('MINIO_ENDPOINT', 'localhost:9010')}",
        aws_access_key_id=os.getenv("MINIO_ACCESS_KEY", "minioadmin"),
        aws_secret_access_key=os.getenv("MINIO_SECRET_KEY", "minioadmin"),
    )


async def fetch_object(storage_key: str) -> bytes:
    def read() -> bytes:
        return get_s3_client().get_object(Bucket=MINIO_BUCKET, Key=storage_key)["Body"].read()

    return await asyncio.to_thread(read)


def ensure_bucket() -> None:
    client = get_s3_client()
    buckets = {b["Name"] for b in client.list_buckets().get("Buckets", [])}
    if MINIO_BUCKET not in buckets:
        client.create_bucket(Bucket=MINIO_BUCKET)
