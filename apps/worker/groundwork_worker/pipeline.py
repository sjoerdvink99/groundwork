from collections.abc import Awaitable, Callable

from groundwork_worker.metrics import RunMetrics
from groundwork_worker.reporting import SilentReporter, StageReporter
from groundwork_worker.tasks.cluster import cluster_corpus
from groundwork_worker.tasks.communities import build_corpus_communities
from groundwork_worker.tasks.complete import mark_complete
from groundwork_worker.tasks.corefer import corefer_corpus, resolve_backings
from groundwork_worker.tasks.embed import embed_document
from groundwork_worker.tasks.extract import extract_document
from groundwork_worker.tasks.ground import ground_document
from groundwork_worker.tasks.parse import parse_stored_document
from groundwork_worker.tasks.project import project_corpus_spaces
from groundwork_worker.tasks.relate import relate_corpus
from groundwork_worker.tasks.resolve_temporal import resolve_corpus
from groundwork_worker.tasks.segment import segment_stored_document
from groundwork_worker.tasks.similarities import compute_similarities
from groundwork_worker.tasks.verify import verify_document


async def _run_stage(
    progress: StageReporter,
    name: str,
    stage: Callable[[str], Awaitable[object]],
    corpus_id: str,
) -> None:
    progress.start(name, 1)
    await stage(corpus_id)
    progress.finish("done")


async def run_document_stages(
    run_id: str,
    corpus_id: str,
    document_id: str,
    reporter: StageReporter | None = None,
    metrics: RunMetrics | None = None,
) -> list[str]:
    progress = reporter or SilentReporter()
    counter = metrics or RunMetrics(run_id)

    progress.start("parse", 1)
    async with counter.stage("parse"):
        parsed = await parse_stored_document(document_id, counter)
    progress.finish(f"{len(parsed.blocks)} blocks")

    progress.start("segment", 1)
    async with counter.stage("segment"):
        segments = await segment_stored_document(document_id, counter)
    progress.finish(f"{len(segments)} segments")

    async with counter.stage("extract"):
        argument_ids = await extract_document(
            corpus_id, document_id, reporter=progress, metrics=counter
        )
    async with counter.stage("verify"):
        await verify_document(argument_ids, corpus_id=corpus_id, reporter=progress, metrics=counter)
    async with counter.stage("ground"):
        await ground_document(argument_ids, corpus_id=corpus_id, reporter=progress, metrics=counter)

    progress.start("embed", 1)
    await embed_document(argument_ids, corpus_id, run_id)
    progress.finish(f"{len(argument_ids)} arguments")

    await counter.flush()
    return argument_ids


async def run_corpus_stages(
    run_id: str,
    corpus_id: str,
    reporter: StageReporter | None = None,
    metrics: RunMetrics | None = None,
) -> None:
    progress = reporter or SilentReporter()
    counter = metrics or RunMetrics(run_id)

    async with counter.stage("corefer"):
        await corefer_corpus(corpus_id, progress, metrics=counter)
        await resolve_backings(corpus_id, counter)
    await _run_stage(progress, "similarities", compute_similarities, corpus_id)
    async with counter.stage("cluster"):
        await _run_stage(progress, "cluster", cluster_corpus, corpus_id)
    async with counter.stage("relate"):
        await relate_corpus(corpus_id, progress)
    async with counter.stage("communities"):
        await _run_stage(progress, "communities", build_corpus_communities, corpus_id)
    await _run_stage(progress, "temporal", resolve_corpus, corpus_id)
    await _run_stage(progress, "project", project_corpus_spaces, corpus_id)
    await counter.flush()
    await mark_complete(run_id)
