import logging
import uuid
from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.agents.context import (
    AgentContext,
    AuthoredClaimInput,
    OperationContext,
    SemanticGroupInput,
)
from groundwork.agents.runtime import AgentRuntime
from groundwork.config import settings
from groundwork.domain.agent import AgentRequest
from groundwork.llm.openai_provider import get_provider
from groundwork.repositories.embedding import EmbeddingRepository

logger = logging.getLogger(__name__)


def _parse_uuids(raw_ids: list[str]) -> list[uuid.UUID]:
    parsed: list[uuid.UUID] = []
    for raw in raw_ids:
        try:
            parsed.append(uuid.UUID(raw))
        except ValueError:
            continue
    return parsed


def _build_agent_context(
    corpus_id: uuid.UUID,
    request: AgentRequest,
    session: AsyncSession,
    embedding_repo: EmbeddingRepository,
) -> AgentContext:
    query = request.messages[-1].content if request.messages else ""

    selected_ids = _parse_uuids(
        request.selected_argument_ids[: settings.agent_max_selected_arguments]
    )

    authored_claims = [
        AuthoredClaimInput(id=c.id, text=c.text) for c in request.authored_claims if c.text.strip()
    ]

    semantic_groups: list[SemanticGroupInput] = []
    for group in request.semantic_groups:
        argument_ids = _parse_uuids(group.argument_ids)
        if group.label.strip() and argument_ids:
            semantic_groups.append(
                SemanticGroupInput(label=group.label.strip(), argument_ids=argument_ids)
            )

    op_ctx = OperationContext(
        corpus_id=corpus_id,
        session=session,
        embedding_repo=embedding_repo,
        selected_argument_ids=selected_ids,
        authored_claims=authored_claims,
        semantic_groups=semantic_groups,
    )

    return AgentContext(
        request=request,
        query=query,
        use_case=request.use_case,
        operation=request.operation,
        hint=request.hint,
        op_ctx=op_ctx,
    )


async def agent_stream(
    corpus_id: uuid.UUID,
    request: AgentRequest,
    session: AsyncSession,
    embedding_repo: EmbeddingRepository,
) -> AsyncGenerator[str, None]:
    provider = get_provider()
    runtime = AgentRuntime(provider)
    ctx = _build_agent_context(corpus_id, request, session, embedding_repo)

    logger.info(
        "agent_turn_start corpus=%s operation=%s query=%r",
        corpus_id,
        request.operation,
        ctx.query[:100],
    )

    async for frame in runtime.run(ctx):
        yield frame
