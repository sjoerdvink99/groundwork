import asyncio

from groundwork_shared.measure import measure_document
from groundwork_shared.models import DocumentModel
from groundwork_worker._db import get_session
from groundwork_worker._storage import MINIO_BUCKET, get_s3_client
from sqlalchemy import select


async def main() -> None:
    async with get_session() as session:
        documents = list(
            (await session.execute(select(DocumentModel).where(DocumentModel.char_count == 0)))
            .scalars()
            .all()
        )

    if not documents:
        print("every document already has a char_count")
        return

    s3 = get_s3_client()
    measured = 0
    failed: list[str] = []

    for doc in documents:
        try:
            obj = s3.get_object(Bucket=MINIO_BUCKET, Key=doc.storage_key)
            measure = measure_document(doc.filename, obj["Body"].read())
        except Exception as exc:
            failed.append(f"{doc.filename} ({type(exc).__name__})")
            continue

        async with get_session() as session:
            stored = await session.get(DocumentModel, doc.id)
            if stored:
                stored.char_count = measure.char_count
                await session.commit()
        measured += 1
        print(f"{doc.filename}: {measure.char_count:,} chars")

    print(f"\nmeasured {measured}/{len(documents)} documents")
    if failed:
        print("could not read:")
        for name in failed:
            print(f"  {name}")


if __name__ == "__main__":
    asyncio.run(main())
