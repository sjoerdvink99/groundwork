import asyncio
import logging
import uuid

import networkx as nx
from groundwork_shared.enums import PipelineStage
from groundwork_shared.models import (
    ArgumentModel,
    ClaimModel,
    CommunitySummaryModel,
    CrossDocRelationModel,
    GroundsModel,
    RebuttalModel,
    WarrantModel,
    WarrantSimilarityModel,
)
from openai import APIConnectionError, APITimeoutError, InternalServerError, RateLimitError
from sqlalchemy import delete, select

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.corpus import load_corpus_context
from groundwork_worker.llm import extraction_config, get_llm_backend, structured_completion
from groundwork_worker.progress import RedisReporter, mark_stage
from groundwork_worker.prompts.community_summary import build_community_summary_prompt
from groundwork_worker.prompts.schemas import CommunitySummaryOutput

logger = logging.getLogger(__name__)


@celery_app.task(
    name="groundwork_worker.tasks.communities.build_communities",
    bind=True,
    autoretry_for=(RateLimitError, APIConnectionError, APITimeoutError, InternalServerError),
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def build_communities(self, run_id: str, corpus_id: str, session_id: str | None = None) -> dict:
    reporter = RedisReporter(run_id)
    reporter.start("communities", 1)
    asyncio.run(_build_and_mark(run_id, corpus_id, session_id))
    reporter.finish("done")
    return {"corpus_id": corpus_id}


async def _build_and_mark(run_id: str, corpus_id: str, session_id: str | None) -> None:
    await mark_stage(run_id, PipelineStage.CLUSTERING, 0.75)
    await build_corpus_communities(corpus_id, session_id=session_id)


async def build_corpus_communities(corpus_id: str, session_id: str | None = None) -> None:
    config = extraction_config(session_id)
    backend = get_llm_backend(session_id)

    async with get_session() as session:
        corpus_context = await load_corpus_context(session, corpus_id)
        args_result = await session.execute(
            select(ArgumentModel.id).where(ArgumentModel.corpus_id == uuid.UUID(corpus_id))
        )
        argument_ids = [row[0] for row in args_result.all()]

    if len(argument_ids) < config.community_min_size:
        return

    graph = nx.Graph()
    graph.add_nodes_from([str(a) for a in argument_ids])

    async with get_session() as session:
        relations_result = await session.execute(
            select(
                CrossDocRelationModel.source_argument_id,
                CrossDocRelationModel.target_argument_id,
                CrossDocRelationModel.confidence,
            ).where(CrossDocRelationModel.source_argument_id.in_(argument_ids))
        )
        for row in relations_result.all():
            src, tgt, conf = str(row[0]), str(row[1]), row[2]
            if graph.has_node(src) and graph.has_node(tgt):
                if graph.has_edge(src, tgt):
                    graph[src][tgt]["weight"] = max(graph[src][tgt]["weight"], conf)
                else:
                    graph.add_edge(src, tgt, weight=conf)

        warrants_result = await session.execute(
            select(WarrantModel.id, WarrantModel.argument_id).where(
                WarrantModel.argument_id.in_(argument_ids)
            )
        )
        warrant_to_arg: dict[str, str] = {str(row[0]): str(row[1]) for row in warrants_result.all()}

        if warrant_to_arg:
            warrant_uuid_keys = [uuid.UUID(w) for w in warrant_to_arg]
            sim_result = await session.execute(
                select(
                    WarrantSimilarityModel.warrant_id_a,
                    WarrantSimilarityModel.warrant_id_b,
                    WarrantSimilarityModel.similarity,
                ).where(WarrantSimilarityModel.warrant_id_a.in_(warrant_uuid_keys))
            )
            for row in sim_result.all():
                wa, wb, sim = str(row[0]), str(row[1]), float(row[2])
                arg_a = warrant_to_arg.get(wa)
                arg_b = warrant_to_arg.get(wb)
                if (
                    arg_a
                    and arg_b
                    and arg_a != arg_b
                    and graph.has_node(arg_a)
                    and graph.has_node(arg_b)
                ):
                    weight = sim * 0.5
                    if graph.has_edge(arg_a, arg_b):
                        graph[arg_a][arg_b]["weight"] = max(graph[arg_a][arg_b]["weight"], weight)
                    else:
                        graph.add_edge(arg_a, arg_b, weight=weight)

    if graph.number_of_edges() == 0:
        return

    communities = list(nx.community.greedy_modularity_communities(graph, weight="weight"))
    communities = [c for c in communities if len(c) >= config.community_min_size]

    if not communities:
        return

    arg_id_set = {str(a) for a in argument_ids}

    async with get_session() as session:
        await session.execute(
            delete(CommunitySummaryModel).where(
                CommunitySummaryModel.corpus_id == uuid.UUID(corpus_id)
            )
        )
        await session.commit()

        for community_nodes in communities:
            community_arg_ids = [n for n in community_nodes if n in arg_id_set]
            if len(community_arg_ids) < config.community_min_size:
                continue

            arg_data = await _load_argument_data(session, community_arg_ids)
            if not arg_data:
                continue

            prompt = build_community_summary_prompt(arg_data, corpus_context)
            output = await structured_completion(
                backend,
                config.model,
                [
                    {"role": "system", "content": prompt["system"]},
                    {"role": "user", "content": prompt["user"]},
                ],
                CommunitySummaryOutput,
            )
            if not output:
                continue

            session.add(
                CommunitySummaryModel(
                    corpus_id=uuid.UUID(corpus_id),
                    argument_ids=[str(a) for a in community_arg_ids],
                    label=output.label,
                    summary=output.summary,
                    main_claim=output.main_claim,
                    shared_warrant_theme=output.shared_warrant_theme,
                    representative_argument_id=uuid.UUID(community_arg_ids[0]),
                    argument_count=len(community_arg_ids),
                )
            )
            await session.commit()


async def _load_argument_data(session, argument_ids: list[str]) -> list[dict]:
    uuid_ids = [uuid.UUID(a) for a in argument_ids[:20]]

    claims_result = await session.execute(
        select(ClaimModel.argument_id, ClaimModel.text, ClaimModel.claim_type).where(
            ClaimModel.argument_id.in_(uuid_ids)
        )
    )
    claims_map = {str(row[0]): {"text": row[1], "type": str(row[2])} for row in claims_result.all()}

    warrants_result = await session.execute(
        select(WarrantModel.argument_id, WarrantModel.text, WarrantModel.warrant_type).where(
            WarrantModel.argument_id.in_(uuid_ids),
            WarrantModel.validation_status != "rejected",
        )
    )
    warrants_map = {
        str(row[0]): {"text": row[1], "type": str(row[2])} for row in warrants_result.all()
    }

    grounds_result = await session.execute(
        select(GroundsModel.argument_id, GroundsModel.text, GroundsModel.grounds_type).where(
            GroundsModel.argument_id.in_(uuid_ids)
        )
    )
    grounds_map: dict[str, list] = {}
    for row in grounds_result.all():
        grounds_map.setdefault(str(row[0]), []).append({"text": row[1], "type": str(row[2])})

    rebuttals_result = await session.execute(
        select(RebuttalModel.argument_id, RebuttalModel.text, RebuttalModel.rebuttal_type).where(
            RebuttalModel.argument_id.in_(uuid_ids)
        )
    )
    rebuttals_map: dict[str, list] = {}
    for row in rebuttals_result.all():
        rebuttals_map.setdefault(str(row[0]), []).append({"text": row[1], "type": str(row[2])})

    result = []
    for arg_id in argument_ids[:20]:
        claim = claims_map.get(arg_id)
        if not claim:
            continue
        warrant = warrants_map.get(arg_id)
        result.append(
            {
                "claim": claim["text"],
                "claim_type": claim["type"],
                "warrant": warrant["text"] if warrant else None,
                "warrant_type": warrant["type"] if warrant else None,
                "grounds": grounds_map.get(arg_id, []),
                "rebuttals": rebuttals_map.get(arg_id, []),
            }
        )
    return result
