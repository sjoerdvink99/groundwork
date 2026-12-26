import logging
import uuid
from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.agents.context import (
    AgentTurn,
    AuthoredClaimInput,
    OperationContext,
    SemanticGroupInput,
)
from groundwork.agents.runtime import QueueReporter, run_turn
from groundwork.config import settings
from groundwork.domain.agent import AgentEvent, AgentRequest
from groundwork.infrastructure.chat_models import workbench_model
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


def _semantic_groups(request: AgentRequest) -> list[SemanticGroupInput]:
    groups = [
        SemanticGroupInput(label=group.label.strip(), argument_ids=_parse_uuids(group.argument_ids))
        for group in request.semantic_groups
    ]
    return [group for group in groups if group.label and group.argument_ids]


def agent_events(
    corpus_id: uuid.UUID,
    request: AgentRequest,
    session: AsyncSession,
    embedding_repo: EmbeddingRepository,
) -> AsyncGenerator[AgentEvent, None]:
    logger.info("operation_started corpus=%s operation=%s", corpus_id, request.operation.value)
    reporter = QueueReporter()
    selected = _parse_uuids(request.selected_argument_ids)
    limit = settings.agent_max_selected_arguments
    if len(selected) > limit:
        reporter.step(f"Reading the first {limit} of {len(selected)} selected arguments")
    ctx = OperationContext(
        corpus_id=corpus_id,
        session=session,
        embedding_repo=embedding_repo,
        model=workbench_model(),
        reporter=reporter,
        selected_argument_ids=selected[:limit],
        authored_claims=[AuthoredClaimInput(id=c.id, text=c.text) for c in request.authored_claims],
        semantic_groups=_semantic_groups(request),
        hint=request.hint,
    )
    turn = AgentTurn(query=request.query, use_case=request.use_case, operation=request.operation)
    return run_turn(turn, ctx, reporter)
