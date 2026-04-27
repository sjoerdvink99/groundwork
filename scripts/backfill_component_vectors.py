import asyncio
import sys
import uuid

from groundwork_shared.models import ArgumentModel
from groundwork_worker._db import get_session
from groundwork_worker._qdrant import ensure_collections
from groundwork_worker.tasks.embed import embed_document
from sqlalchemy import select


async def _argument_ids_by_corpus() -> dict[uuid.UUID, list[str]]:
    async with get_session() as session:
        rows = (await session.execute(select(ArgumentModel.corpus_id, ArgumentModel.id))).all()
    by_corpus: dict[uuid.UUID, list[str]] = {}
    for corpus_id, argument_id in rows:
        by_corpus.setdefault(corpus_id, []).append(str(argument_id))
    return by_corpus


async def main() -> None:
    await ensure_collections()
    by_corpus = await _argument_ids_by_corpus()
    if not by_corpus:
        print("no arguments found")
        return
    for corpus_id, argument_ids in by_corpus.items():
        print(f"{corpus_id}: embedding {len(argument_ids)} arguments", flush=True)
        await embed_document(argument_ids, str(corpus_id), str(uuid.uuid4()))
    print("done")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(1)
