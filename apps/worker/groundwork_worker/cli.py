import argparse
import asyncio
import hashlib
import os
import sys
import time
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import LlmProvider, UseCase
from groundwork_shared.llm import MODEL_ERRORS, describe_failure
from groundwork_shared.models import (
    ArgumentModel,
    ClaimModel,
    CommunitySummaryModel,
    CorpusModel,
    CrossDocRelationModel,
    DocumentModel,
    PipelineRunModel,
    TopicClusterModel,
    WarrantModel,
)
from openai import OpenAIError
from sqlalchemy import func, select

from groundwork_worker._db import get_session
from groundwork_worker._qdrant import ensure_collections
from groundwork_worker._storage import MINIO_BUCKET, ensure_bucket, get_s3_client
from groundwork_worker.config import get_config
from groundwork_worker.credentials import env_endpoint
from groundwork_worker.llm import (
    embed_texts,
    extraction_model,
    get_embedding_client,
)
from groundwork_worker.metrics import format_report
from groundwork_worker.pipeline import run_corpus_stages, run_document_stages

SUPPORTED_SUFFIXES = {".pdf", ".docx", ".txt", ".md"}

BAR_WIDTH = 22
DETAIL_WIDTH = 46
LINE_WIDTH = 118


def _format_duration(seconds: float) -> str:
    if seconds < 60:
        return f"{seconds:.0f}s"
    if seconds < 3600:
        return f"{seconds // 60:.0f}m{seconds % 60:02.0f}s"
    return f"{seconds // 3600:.0f}h{(seconds % 3600) // 60:02.0f}m"


def _clip(text: str) -> str:
    flat = " ".join(text.split())
    return flat if len(flat) <= DETAIL_WIDTH else f"{flat[: DETAIL_WIDTH - 1]}…"


class ConsoleReporter:
    def __init__(self) -> None:
        self._stage = ""
        self._total = 0
        self._done = 0
        self._started = 0.0
        self._live = sys.stdout.isatty()

    def start(self, stage: str, total: int) -> None:
        self._stage = stage
        self._total = total
        self._done = 0
        self._started = time.monotonic()
        self._render("")

    def advance(self, detail: str) -> None:
        self._done += 1
        self._render(detail)

    def finish(self, summary: str) -> None:
        elapsed = _format_duration(time.monotonic() - self._started)
        line = f"    {self._stage:<13}{summary} in {elapsed}"
        sys.stdout.write(f"\r{line.ljust(LINE_WIDTH)}\n" if self._live else f"{line}\n")
        sys.stdout.flush()

    def _render(self, detail: str) -> None:
        if not self._live:
            return
        filled = round(BAR_WIDTH * self._done / self._total) if self._total else BAR_WIDTH
        bar = "█" * filled + "·" * (BAR_WIDTH - filled)
        elapsed = time.monotonic() - self._started
        eta = (
            _format_duration((self._total - self._done) * elapsed / self._done)
            if self._done
            else "--"
        )
        counter = f"{self._done}/{self._total}"
        line = f"    {self._stage:<13}{bar} {counter:>9}  eta {eta:>6}  {_clip(detail)}"
        sys.stdout.write(f"\r{line.ljust(LINE_WIDTH)[:LINE_WIDTH]}")
        sys.stdout.flush()


@dataclass(frozen=True)
class IngestedDocument:
    id: str
    filename: str


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="groundwork-pipeline",
        description=(
            "Run the full Groundwork extraction pipeline on a directory of documents, "
            "without the API or Celery. Requires PostgreSQL, Qdrant, MinIO (make infra) "
            "and a model configured in .env (Claude, a local endpoint, or OpenAI). Redis is used only "
            "for live progress and is optional here — the run completes without it."
        ),
    )
    parser.add_argument("directory", type=Path, help="Directory of .pdf/.docx/.txt/.md files")
    parser.add_argument("--name", required=True, help="Name for the new corpus")
    parser.add_argument("--description", default="", help="Corpus description")
    parser.add_argument(
        "--use-case",
        choices=[u.value for u in UseCase],
        default=None,
        help="Domain profile injected into extraction prompts",
    )
    parser.add_argument("--focus", default=None, help="What matters to you in this corpus")
    parser.add_argument("--domain", default=None, help="Subject domain, e.g. 'quantum readiness'")
    parser.add_argument("--role", default=None, help="Your analyst role")
    parser.add_argument("--instructions", default=None, help="Extra extraction instructions")
    return parser.parse_args(argv)


def _build_context(args: argparse.Namespace) -> CorpusContext | None:
    if not any((args.use_case, args.focus, args.domain, args.role, args.instructions)):
        return None
    return CorpusContext(
        use_case=UseCase(args.use_case) if args.use_case else None,
        role=args.role,
        domain=args.domain,
        custom_instructions=args.instructions,
        extraction_focus=args.focus,
    )


def _collect_files(directory: Path) -> list[Path]:
    if not directory.is_dir():
        sys.exit(f"Not a directory: {directory}")
    files = sorted(
        p for p in directory.iterdir() if p.is_file() and p.suffix.lower() in SUPPORTED_SUFFIXES
    )
    if not files:
        sys.exit(f"No supported documents ({', '.join(sorted(SUPPORTED_SUFFIXES))}) in {directory}")
    return files


async def _create_corpus(
    name: str, description: str, context: CorpusContext | None, files: list[Path]
) -> tuple[str, str, list[IngestedDocument]]:
    s3 = get_s3_client()
    async with get_session() as session:
        corpus = CorpusModel(
            name=name,
            description=description,
            context=context.model_dump(mode="json") if context else None,
        )
        session.add(corpus)
        await session.flush()

        documents: list[IngestedDocument] = []
        for path in files:
            content = path.read_bytes()
            content_hash = hashlib.sha256(content).hexdigest()
            storage_key = f"{corpus.id}/{content_hash}/{path.name}"
            s3.put_object(
                Bucket=MINIO_BUCKET, Key=storage_key, Body=content, ContentLength=len(content)
            )
            doc = DocumentModel(
                corpus_id=corpus.id,
                filename=path.name,
                title=path.stem,
                source_type=path.suffix.lstrip(".").lower(),
                content_hash=content_hash,
                storage_key=storage_key,
            )
            session.add(doc)
            await session.flush()
            documents.append(IngestedDocument(id=str(doc.id), filename=path.name))

        run = PipelineRunModel(corpus_id=corpus.id, stage="parsing", total_documents=len(documents))
        session.add(run)
        await session.commit()
        return str(corpus.id), str(run.id), documents


async def _mark_failed(run_id: str, message: str) -> None:
    async with get_session() as session:
        result = await session.execute(
            select(PipelineRunModel).where(PipelineRunModel.id == uuid.UUID(run_id))
        )
        run = result.scalar_one_or_none()
        if run:
            run.stage = "failed"
            run.error_message = message[:2000]
            run.completed_at = datetime.now(UTC)
            await session.commit()


async def _print_summary(corpus_id: str, run_id: str) -> None:
    corpus_uuid = uuid.UUID(corpus_id)
    async with get_session() as session:
        arguments = await session.scalar(
            select(func.count(ArgumentModel.id)).where(ArgumentModel.corpus_id == corpus_uuid)
        )
        claims = await session.scalar(
            select(func.count(ClaimModel.id))
            .join(ArgumentModel, ClaimModel.argument_id == ArgumentModel.id)
            .where(ArgumentModel.corpus_id == corpus_uuid)
        )
        warrants = await session.scalar(
            select(func.count(WarrantModel.id))
            .join(ArgumentModel, WarrantModel.argument_id == ArgumentModel.id)
            .where(ArgumentModel.corpus_id == corpus_uuid)
        )
        clusters = await session.scalar(
            select(func.count(TopicClusterModel.id)).where(
                TopicClusterModel.corpus_id == corpus_uuid
            )
        )
        communities = await session.scalar(
            select(func.count(CommunitySummaryModel.id)).where(
                CommunitySummaryModel.corpus_id == corpus_uuid
            )
        )
        relations = await session.scalar(
            select(func.count(CrossDocRelationModel.id))
            .join(ArgumentModel, CrossDocRelationModel.source_argument_id == ArgumentModel.id)
            .where(ArgumentModel.corpus_id == corpus_uuid)
        )

    print("\nDone.")
    print(f"  arguments:   {arguments}")
    print(f"  claims:      {claims}")
    print(f"  warrants:    {warrants}")
    print(f"  clusters:    {clusters}")
    print(f"  communities: {communities}")
    print(f"  relations:   {relations}")

    report = await _run_metrics(run_id)
    if report:
        print("\nExtraction report")
        print(format_report(report))

    print(f"\nCorpus id: {corpus_id}")


async def _run_metrics(run_id: str) -> dict:
    async with get_session() as session:
        result = await session.execute(
            select(PipelineRunModel.metrics).where(PipelineRunModel.id == uuid.UUID(run_id))
        )
        return result.scalar_one_or_none() or {}


async def _served_models() -> str:
    try:
        listing = await get_embedding_client().models.list()
    except OpenAIError:
        return ""
    return "\n".join(f"  {name}" for name in sorted(model.id for model in listing.data))


async def _check_models() -> None:
    config = get_config()
    endpoint = env_endpoint()
    try:
        await extraction_model().verify()
    except MODEL_ERRORS as exc:
        if endpoint.provider is LlmProvider.CLAUDE:
            sys.exit(f"Claude model '{endpoint.model}' is unusable: {describe_failure(exc)}")
        address = endpoint.base_url or "the OpenAI API"
        available = await _served_models()
        served = f"\n\n{address} serves:\n{available}" if available else ""
        sys.exit(
            f"Chat model '{endpoint.model}' is unusable: {exc}{served}\n\n"
            "OPENAI_MODEL and OPENAI_REASONING_MODEL in .env must name one of these."
        )
    print(f"Extraction model: {endpoint.model} ({endpoint.provider})")

    expected = int(os.getenv("QDRANT_EMBEDDING_DIM", "768"))
    try:
        vectors = await embed_texts(get_embedding_client(), config.embedding_model, ["probe"])
    except Exception as exc:
        sys.exit(f"Embedding model '{config.embedding_model}' is unusable: {exc}")
    if not vectors or len(vectors[0]) != expected:
        got = len(vectors[0]) if vectors else 0
        sys.exit(
            f"Embedding model '{config.embedding_model}' returns {got} dimensions, "
            f"but QDRANT_EMBEDDING_DIM is {expected}."
        )


async def _ingest(args: argparse.Namespace) -> None:
    files = _collect_files(args.directory)
    context = _build_context(args)

    await _check_models()
    await ensure_collections()
    ensure_bucket()

    corpus_id, run_id, documents = await _create_corpus(args.name, args.description, context, files)
    print(f"Corpus '{args.name}' created ({corpus_id}) with {len(documents)} documents.")
    if context and context.extraction_focus:
        print(f"Extraction focus: {context.extraction_focus}")

    reporter = ConsoleReporter()
    started = time.monotonic()
    try:
        for i, doc in enumerate(documents, start=1):
            doc_started = time.monotonic()
            print(f"\n[{i}/{len(documents)}] {doc.filename}")
            argument_ids = await run_document_stages(run_id, corpus_id, doc.id, reporter)
            elapsed = time.monotonic() - doc_started
            print(f"    {len(argument_ids)} arguments in {_format_duration(elapsed)}")

        print("\nCorpus-level analysis")
        await run_corpus_stages(run_id, corpus_id, reporter)
    except Exception as exc:
        await _mark_failed(run_id, f"{type(exc).__name__}: {exc}")
        raise

    print(f"\nTotal time: {_format_duration(time.monotonic() - started)}")
    await _print_summary(corpus_id, run_id)


def main() -> None:
    asyncio.run(_ingest(_parse_args()))


if __name__ == "__main__":
    main()
