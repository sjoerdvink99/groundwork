from typing import Any

from groundwork.agents.context import OperationContext
from groundwork.agents.handles import (
    HandleTable,
    argument_text,
    build_handle_table,
    load_arguments,
)
from groundwork.agents.outcome import OperationOutcome
from groundwork.agents.reporting import plural
from groundwork.domain.search import COMPONENT_KINDS
from groundwork.repositories.models import ArgumentModel
from groundwork.repositories.search import SearchRepository
from groundwork.services.search import component_search

_SEARCH_DEPTH = 24
_RETRIEVED_ARGUMENTS = 8
_SOURCE_TEXT_CHARS = 220


def _sources(arguments: list[ArgumentModel], table: HandleTable) -> list[dict[str, Any]]:
    return [
        {
            "handle": table.tag_for(argument.id) or "",
            "argument_id": str(argument.id),
            "claim_text": argument_text(argument).strip()[:_SOURCE_TEXT_CHARS],
        }
        for argument in arguments
    ]


async def run_inquiry(ctx: OperationContext) -> OperationOutcome:
    question = (ctx.hint or "").strip()
    argument_ids = ctx.selected_argument_ids
    if question and not argument_ids:
        hits = await component_search(
            question,
            ctx.corpus_id,
            COMPONENT_KINDS,
            ctx.embedding_repo,
            SearchRepository(ctx.session),
            limit=_SEARCH_DEPTH,
        )
        argument_ids = list(dict.fromkeys(hit.argument_id for hit in hits))[:_RETRIEVED_ARGUMENTS]

    arguments = await load_arguments(argument_ids, ctx.session)
    table = build_handle_table(arguments)
    origin = "you selected" if ctx.selected_argument_ids else "found in the corpus"
    ctx.reporter.step(f"Reading {plural(len(arguments), 'argument')} {origin}")
    return OperationOutcome(
        handles=table,
        payload={"type": "inquire", "question": question, "sources": _sources(arguments, table)},
        results_context=""
        if arguments
        else "No arguments in the corpus matched this question. Say so in one sentence.",
    )
