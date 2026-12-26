from uuid import UUID

from groundwork.agents.command import interpret
from groundwork.domain.command import (
    AskResult,
    CommandResult,
    FrameResult,
    GatherResult,
    UnclearResult,
)
from groundwork.domain.search import COMPONENT_KINDS, SearchResultKind
from groundwork.infrastructure.chat_models import workbench_model
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.repositories.search import SearchRepository
from groundwork.services.search import component_search

_GATHER_POOL = 60


async def run_command(
    corpus_id: UUID,
    utterance: str,
    embedding_repo: EmbeddingRepository,
    search_repo: SearchRepository,
) -> CommandResult:
    directive = await interpret(utterance, workbench_model())
    if directive.intent == "gather":
        requested: list[SearchResultKind] = [
            kind for kind in COMPONENT_KINDS if kind in {k.value for k in directive.kinds}
        ]
        hits = await component_search(
            directive.query,
            corpus_id,
            requested or COMPONENT_KINDS,
            embedding_repo,
            search_repo,
            limit=_GATHER_POOL,
        )
        return GatherResult(
            reply=directive.reply,
            kinds=list(directive.kinds),
            count=directive.count,
            component_ids=[hit.component_id for hit in hits],
        )
    if directive.intent == "frame":
        return FrameResult(reply=directive.reply, claims=list(directive.claims))
    if directive.intent == "ask":
        return AskResult(reply=directive.reply, question=directive.question)
    return UnclearResult(reply=directive.reply)
