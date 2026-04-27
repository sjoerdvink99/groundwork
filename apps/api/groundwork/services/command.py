from uuid import UUID

from groundwork.agents.command import interpret
from groundwork.domain.command import (
    AskResult,
    CommandResult,
    FrameResult,
    GatherResult,
    UnclearResult,
)
from groundwork.llm.openai_provider import get_provider
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.services.search import semantic_search

_GATHER_POOL = 20


async def run_command(
    corpus_id: UUID,
    utterance: str,
    embedding_repo: EmbeddingRepository,
) -> CommandResult:
    directive = await interpret(utterance, get_provider())
    if directive.intent == "gather":
        argument_ids = await semantic_search(
            directive.query, corpus_id, embedding_repo, limit=_GATHER_POOL
        )
        return GatherResult(
            reply=directive.reply,
            query=directive.query,
            kinds=list(directive.kinds),
            count=directive.count,
            argument_ids=argument_ids,
        )
    if directive.intent == "frame":
        return FrameResult(reply=directive.reply, claims=list(directive.claims))
    if directive.intent == "ask":
        return AskResult(reply=directive.reply, question=directive.question)
    return UnclearResult(reply=directive.reply)
