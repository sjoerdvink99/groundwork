import asyncio
import hashlib
import pathlib
import sys

from groundwork_shared.models import DocumentModel
from groundwork_worker._db import get_session
from groundwork_worker._storage import MINIO_BUCKET, ensure_bucket, get_s3_client
from sqlalchemy import select

SOURCE_ROOT = pathlib.Path(__file__).resolve().parent.parent / "data"
SUPPORTED_SUFFIXES = {".pdf", ".docx", ".txt", ".md"}


def _index_by_hash() -> dict[str, pathlib.Path]:
    index: dict[str, pathlib.Path] = {}
    if not SOURCE_ROOT.is_dir():
        return index
    for path in SOURCE_ROOT.rglob("*"):
        if path.is_file() and path.suffix.lower() in SUPPORTED_SUFFIXES:
            index[hashlib.sha256(path.read_bytes()).hexdigest()] = path
    return index


async def main() -> None:
    async with get_session() as session:
        documents = list((await session.execute(select(DocumentModel))).scalars().all())

    if not documents:
        print("no documents in the database, load a graph first")
        return

    by_hash = _index_by_hash()
    if not by_hash:
        print(f"no source files under {SOURCE_ROOT}, so the original files are not restored")
        print("the reader then shows no figures and does not repair the text")
        return

    ensure_bucket()
    s3 = get_s3_client()
    restored = 0
    missing: list[str] = []

    for doc in documents:
        path = by_hash.get(doc.content_hash)
        if not path:
            missing.append(doc.filename)
            continue
        content = path.read_bytes()
        s3.put_object(
            Bucket=MINIO_BUCKET,
            Key=doc.storage_key,
            Body=content,
            ContentLength=len(content),
        )
        restored += 1

    print(f"restored {restored}/{len(documents)} documents to MinIO")
    for filename in missing:
        print(f"  missing source: {filename}")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(1)
