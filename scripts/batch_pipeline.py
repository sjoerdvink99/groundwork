import argparse
import asyncio
import subprocess
import sys
import time
import tomllib
import uuid
from dataclasses import dataclass, field
from pathlib import Path

from groundwork_shared.enums import UseCase
from groundwork_shared.models import ArgumentModel, CorpusModel
from groundwork_worker._db import get_session
from sqlalchemy import func, select

REPO_ROOT = Path(__file__).resolve().parent.parent
SUPPORTED_SUFFIXES = {".pdf", ".docx", ".txt", ".md"}

_OPTIONAL_FLAGS = {
    "description": "--description",
    "use_case": "--use-case",
    "focus": "--focus",
    "domain": "--domain",
    "role": "--role",
    "instructions": "--instructions",
}


@dataclass
class Job:
    directory: Path
    name: str
    options: dict[str, str] = field(default_factory=dict)

    def command(self) -> list[str]:
        argv = [
            sys.executable,
            "-m",
            "groundwork_worker.cli",
            str(self.directory),
            "--name",
            self.name,
        ]
        for key, flag in _OPTIONAL_FLAGS.items():
            value = self.options.get(key)
            if value:
                argv += [flag, value]
        return argv


@dataclass
class Outcome:
    name: str
    status: str
    seconds: float
    log: Path


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="batch-pipeline",
        description=(
            "Run the extraction pipeline over several corpora in sequence, unattended. "
            "Each corpus runs in its own process, so one failure does not stop the rest."
        ),
    )
    parser.add_argument("manifest", type=Path, help="TOML file describing the corpora")
    parser.add_argument(
        "--log-dir",
        type=Path,
        default=REPO_ROOT / "logs",
        help="Where per-corpus logs are written (default: ./logs)",
    )
    parser.add_argument(
        "--skip-existing",
        action="store_true",
        help="Skip a corpus whose name already has arguments in the database",
    )
    parser.add_argument(
        "--only",
        action="append",
        default=[],
        metavar="NAME",
        help="Run only the named corpus; repeat the flag for several",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate the manifest and print the commands without running them",
    )
    return parser.parse_args(argv)


def load_jobs(manifest: Path) -> list[Job]:
    if not manifest.is_file():
        sys.exit(f"Manifest not found: {manifest}")
    try:
        parsed = tomllib.loads(manifest.read_text())
    except tomllib.TOMLDecodeError as exc:
        sys.exit(f"Manifest is not valid TOML: {exc}")

    entries = parsed.get("corpus")
    if not entries:
        sys.exit("Manifest has no [[corpus]] entries")

    jobs: list[Job] = []
    problems: list[str] = []
    seen: set[str] = set()

    for index, entry in enumerate(entries, start=1):
        label = entry.get("name") or f"entry {index}"

        name = entry.get("name")
        if not name:
            problems.append(f"{label}: missing 'name'")
        elif name in seen:
            problems.append(f"{label}: duplicate name")
        else:
            seen.add(name)

        raw_directory = entry.get("directory")
        if not raw_directory:
            problems.append(f"{label}: missing 'directory'")
            continue

        directory = Path(raw_directory)
        if not directory.is_absolute():
            directory = REPO_ROOT / directory
        if not directory.is_dir():
            problems.append(f"{label}: not a directory — {directory}")
        elif not any(p.suffix.lower() in SUPPORTED_SUFFIXES for p in directory.iterdir()):
            problems.append(f"{label}: no supported documents in {directory}")

        use_case = entry.get("use_case")
        if use_case and use_case not in {u.value for u in UseCase}:
            problems.append(
                f"{label}: unknown use_case '{use_case}' "
                f"(expected one of {', '.join(u.value for u in UseCase)})"
            )

        unknown = set(entry) - {"name", "directory", *_OPTIONAL_FLAGS}
        if unknown:
            problems.append(f"{label}: unknown key(s) {', '.join(sorted(unknown))}")

        if name:
            options = {key: str(entry[key]) for key in _OPTIONAL_FLAGS if entry.get(key)}
            jobs.append(Job(directory=directory, name=name, options=options))

    if problems:
        sys.exit("Manifest problems:\n" + "\n".join(f"  - {problem}" for problem in problems))
    return jobs


async def extracted_corpus_names() -> set[str]:
    async with get_session() as session:
        result = await session.execute(
            select(CorpusModel.name)
            .join(ArgumentModel, ArgumentModel.corpus_id == CorpusModel.id)
            .group_by(CorpusModel.name)
            .having(func.count(ArgumentModel.id) > 0)
        )
        return set(result.scalars().all())


def run_job(job: Job, log_path: Path) -> tuple[str, float]:
    started = time.monotonic()
    with log_path.open("w", encoding="utf-8") as log:
        process = subprocess.Popen(
            job.command(),
            cwd=REPO_ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
        assert process.stdout
        for line in process.stdout:
            log.write(line)
            log.flush()
            sys.stdout.write(f"  {line}")
            sys.stdout.flush()
        code = process.wait()
    return ("ok" if code == 0 else f"failed (exit {code})", time.monotonic() - started)


def _format_duration(seconds: float) -> str:
    if seconds < 60:
        return f"{seconds:.0f}s"
    if seconds < 3600:
        return f"{seconds // 60:.0f}m{seconds % 60:02.0f}s"
    return f"{seconds // 3600:.0f}h{(seconds % 3600) // 60:02.0f}m"


def main() -> None:
    args = _parse_args()
    jobs = load_jobs(args.manifest)

    if args.only:
        known = {job.name for job in jobs}
        missing = [name for name in args.only if name not in known]
        if missing:
            sys.exit(
                f"No corpus named {', '.join(repr(name) for name in missing)} in "
                f"{args.manifest}. It holds: {', '.join(sorted(known))}"
            )
        jobs = [job for job in jobs if job.name in set(args.only)]

    if args.dry_run:
        print(f"{len(jobs)} corpora would run:\n")
        for job in jobs:
            print(f"  {job.name}\n    {' '.join(job.command())}")
        return

    skip = asyncio.run(extracted_corpus_names()) if args.skip_existing else set()
    args.log_dir.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")

    print(f"{len(jobs)} corpora queued · logs in {args.log_dir}\n", flush=True)
    outcomes: list[Outcome] = []
    started = time.monotonic()

    for index, job in enumerate(jobs, start=1):
        log_path = args.log_dir / f"{stamp}-{_slug(job.name)}.log"
        header = f"[{index}/{len(jobs)}] {job.name}"

        if job.name in skip:
            print(f"{header} — already extracted, skipping", flush=True)
            outcomes.append(Outcome(job.name, "skipped", 0.0, log_path))
            continue

        print(f"{header} — {job.directory}", flush=True)
        try:
            status, seconds = run_job(job, log_path)
        except KeyboardInterrupt:
            print("\ninterrupted", flush=True)
            outcomes.append(Outcome(job.name, "interrupted", 0.0, log_path))
            for remaining in jobs[index:]:
                outcomes.append(Outcome(remaining.name, "not started", 0.0, log_path))
            break
        except Exception as exc:
            status, seconds = f"failed ({type(exc).__name__})", 0.0

        print(f"{header} — {status} in {_format_duration(seconds)}\n", flush=True)
        outcomes.append(Outcome(job.name, status, seconds, log_path))

    print(f"\nBatch finished in {_format_duration(time.monotonic() - started)}", flush=True)
    width = max((len(outcome.name) for outcome in outcomes), default=0)
    for outcome in outcomes:
        detail = f"  {_format_duration(outcome.seconds)}" if outcome.seconds else ""
        print(f"  {outcome.name:<{width}}  {outcome.status}{detail}")

    failures = [outcome for outcome in outcomes if outcome.status.startswith("failed")]
    if failures:
        print("\nLogs for the failures:")
        for outcome in failures:
            print(f"  {outcome.log}")
    if failures or any(outcome.status in ("interrupted", "not started") for outcome in outcomes):
        print("\nBatch did not complete. Re-run with ARGS=--skip-existing to resume.")
        sys.exit(1)

    print("\nAll corpora extracted. Run 'make corpus-save' to write corpora/graphs.dump.")


def _slug(name: str) -> str:
    cleaned = "".join(char if char.isalnum() else "-" for char in name.lower())
    return "-".join(part for part in cleaned.split("-") if part) or str(uuid.uuid4())[:8]


if __name__ == "__main__":
    main()
