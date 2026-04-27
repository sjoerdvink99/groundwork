import argparse
import asyncio
import sys
import uuid

from groundwork_shared.models import ArgumentModel, CorpusModel, PipelineRunModel
from groundwork_worker._db import get_session
from groundwork_worker.cli import ConsoleReporter
from groundwork_worker.metrics import format_report
from groundwork_worker.pipeline import run_corpus_stages
from sqlalchemy import func, select


async def _resolve(name_or_id: str) -> tuple[uuid.UUID, str, int]:
    async with get_session() as session:
        query = (
            select(CorpusModel.id, CorpusModel.name, func.count(ArgumentModel.id))
            .outerjoin(ArgumentModel, ArgumentModel.corpus_id == CorpusModel.id)
            .group_by(CorpusModel.id, CorpusModel.name)
        )
        try:
            query = query.where(CorpusModel.id == uuid.UUID(name_or_id))
        except ValueError:
            query = query.where(CorpusModel.name == name_or_id)
        rows = (await session.execute(query)).all()
    if not rows:
        sys.exit(f"No corpus matching '{name_or_id}'. Try 'make corpus-list'.")
    if len(rows) > 1:
        listing = "\n".join(f"  {row[0]}  {row[2]} arguments" for row in rows)
        sys.exit(
            f"{len(rows)} corpora are named '{name_or_id}':\n{listing}\n"
            "Run 'make corpus-prune' to drop the empty ones, or pass the id you want."
        )
    return rows[0][0], rows[0][1], rows[0][2]


async def _latest_run(corpus_id: uuid.UUID) -> str:
    async with get_session() as session:
        run = (
            await session.execute(
                select(PipelineRunModel.id)
                .where(PipelineRunModel.corpus_id == corpus_id)
                .order_by(PipelineRunModel.started_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if run is not None:
            return str(run)
        record = PipelineRunModel(corpus_id=corpus_id, stage="clustering", total_documents=0)
        session.add(record)
        await session.commit()
        return str(record.id)


async def _report(run_id: str) -> dict:
    async with get_session() as session:
        return (
            await session.execute(
                select(PipelineRunModel.metrics).where(PipelineRunModel.id == uuid.UUID(run_id))
            )
        ).scalar_one_or_none() or {}


async def main() -> None:
    parser = argparse.ArgumentParser(
        prog="finish-corpus",
        description=(
            "Run only the corpus-level stages (corefer, similarities, cluster, communities, "
            "relate, temporal, project) for a corpus whose documents are already extracted. "
            "Use this to recover a run that failed after the per-document work completed."
        ),
    )
    parser.add_argument("corpus", help="Corpus name or id")
    args = parser.parse_args()

    corpus_id, name, arguments = await _resolve(args.corpus)
    if arguments == 0:
        sys.exit(f"Corpus '{name}' has no arguments — extract it first with 'make pipeline'.")

    run_id = await _latest_run(corpus_id)
    print(f"Finishing '{name}' ({arguments} arguments)\n")
    await run_corpus_stages(run_id, str(corpus_id), ConsoleReporter())

    report = await _report(run_id)
    if report:
        print("\nExtraction report")
        print(format_report(report))


if __name__ == "__main__":
    asyncio.run(main())
