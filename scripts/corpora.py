import argparse
import asyncio
import os
import sys

from groundwork_shared.models import ArgumentModel, CorpusModel, DocumentModel
from groundwork_worker._db import get_session
from sqlalchemy import delete, func, select


def _dbname() -> str:
    url = os.getenv("DATABASE_URL", "")
    tail = url.rsplit("/", 1)[-1] if "/" in url else ""
    return tail.split("?", 1)[0] or "groundwork"


def _dsn(database: str | None = None) -> str:
    url = os.getenv("DATABASE_URL", "").replace("postgresql+asyncpg://", "postgresql://", 1)
    for local in ("@localhost:", "@127.0.0.1:"):
        url = url.replace(local, "@host.docker.internal:", 1)
    if database:
        head, _, tail = url.rpartition("/")
        url = f"{head}/{database}" + (f"?{tail.split('?', 1)[1]}" if "?" in tail else "")
    return url


def _target() -> str:
    url = os.getenv("DATABASE_URL", "")
    return url.rsplit("@", 1)[-1] if "@" in url else url or "(DATABASE_URL unset)"


async def _rows() -> list[tuple[str, int, int]]:
    async with get_session() as session:
        result = await session.execute(
            select(
                CorpusModel.name,
                func.count(DocumentModel.id.distinct()),
                func.count(ArgumentModel.id.distinct()),
            )
            .outerjoin(DocumentModel, DocumentModel.corpus_id == CorpusModel.id)
            .outerjoin(ArgumentModel, ArgumentModel.corpus_id == CorpusModel.id)
            .group_by(CorpusModel.id, CorpusModel.name)
            .order_by(CorpusModel.name)
        )
        return [(name, documents, arguments) for name, documents, arguments in result.all()]


async def command_list() -> None:
    rows = await _rows()
    print(f"{_target()}\n")
    if not rows:
        print("  no corpora")
        return
    width = max(len(name) for name, _, _ in rows)
    print(f"  {'corpus':<{width}}  documents  arguments")
    for name, documents, arguments in rows:
        flag = "" if arguments else "   ← no arguments"
        print(f"  {name:<{width}}  {documents:>9}  {arguments:>9}{flag}")


async def command_prune() -> None:
    async with get_session() as session:
        empty = (
            await session.execute(
                select(CorpusModel.id, CorpusModel.name)
                .outerjoin(ArgumentModel, ArgumentModel.corpus_id == CorpusModel.id)
                .group_by(CorpusModel.id, CorpusModel.name)
                .having(func.count(ArgumentModel.id) == 0)
            )
        ).all()
        if not empty:
            print("Nothing to prune — every corpus has arguments.")
            return
        await session.execute(
            delete(CorpusModel).where(CorpusModel.id.in_([row[0] for row in empty]))
        )
        await session.commit()
    for _, name in empty:
        print(f"dropped {name}")


async def command_drop(name: str) -> None:
    async with get_session() as session:
        found = (
            (await session.execute(select(CorpusModel.id).where(CorpusModel.name == name)))
            .scalars()
            .all()
        )
        if not found:
            sys.exit(f"No corpus named '{name}'. Run 'make corpus-list' to see what exists.")
        await session.execute(delete(CorpusModel).where(CorpusModel.id.in_(found)))
        await session.commit()
    print(f"dropped {name}")


async def command_check() -> None:
    rows = await _rows()
    populated = [row for row in rows if row[2] > 0]
    if not populated:
        await command_list()
        sys.exit(
            "\nNo corpus has any arguments — refusing to write an empty dump.\n"
            "Check that DATABASE_URL points at the database you extracted into."
        )
    total = sum(row[2] for row in populated)
    print(f"{len(populated)} corpora, {total} arguments in {_target()}")


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="corpora",
        description="Inspect and remove corpora in the database the pipeline writes to.",
    )
    subcommands = parser.add_subparsers(dest="command", required=True)
    subcommands.add_parser("list", help="Show every corpus with document and argument counts")
    subcommands.add_parser("prune", help="Drop every corpus that produced no arguments")
    subcommands.add_parser("check", help="Fail unless some corpus has arguments")
    subcommands.add_parser("dbname", help="Print the database name from DATABASE_URL")
    dsn = subcommands.add_parser(
        "dsn", help="DATABASE_URL as a libpq URL reachable from a container"
    )
    dsn.add_argument("--database")
    drop = subcommands.add_parser("drop", help="Drop one corpus by name")
    drop.add_argument("name")

    args = parser.parse_args()
    if args.command == "list":
        asyncio.run(command_list())
    elif args.command == "prune":
        asyncio.run(command_prune())
    elif args.command == "check":
        asyncio.run(command_check())
    elif args.command == "dbname":
        print(_dbname())
    elif args.command == "dsn":
        print(_dsn(args.database))
    else:
        asyncio.run(command_drop(args.name))


if __name__ == "__main__":
    main()
