import asyncio
import logging
from collections.abc import AsyncGenerator, AsyncIterator

from groundwork.agents.context import AgentTurn, OperationContext
from groundwork.agents.handles import HandleTable
from groundwork.agents.operations import OPERATIONS
from groundwork.agents.outcome import OperationOutcome
from groundwork.agents.prompts import narration_messages
from groundwork.config import settings
from groundwork.domain.agent import (
    AgentDoneEvent,
    AgentEvent,
    CitationHandle,
    CitationMapEvent,
    ErrorEvent,
    MessageDeltaEvent,
    OperationResultEvent,
    ProgressEvent,
    ReasoningEvent,
)
from groundwork.llm.errors import describe_failure

logger = logging.getLogger(__name__)


class QueueReporter:
    def __init__(self) -> None:
        self._events: asyncio.Queue[AgentEvent | None] = asyncio.Queue()

    def step(self, text: str) -> None:
        self._events.put_nowait(ReasoningEvent(text=text))

    def progress(self, done: int, total: int) -> None:
        self._events.put_nowait(ProgressEvent(done=done, total=total))

    def close(self) -> None:
        self._events.put_nowait(None)

    async def events(self) -> AsyncIterator[AgentEvent]:
        while (event := await self._events.get()) is not None:
            yield event


def _citations(table: HandleTable) -> CitationMapEvent:
    return CitationMapEvent(handles=[CitationHandle(**entry) for entry in table.to_payload()])


async def _narrate(
    turn: AgentTurn, ctx: OperationContext, outcome: OperationOutcome
) -> AsyncGenerator[AgentEvent, None]:
    messages = narration_messages(
        OPERATIONS[turn.operation].persona,
        turn.use_case,
        turn.operation,
        turn.query,
        ctx.hint,
        outcome,
    )
    tokens = await ctx.provider.stream_text(
        messages, temperature=settings.agent_synthesis_temperature
    )
    async for token in tokens:
        yield MessageDeltaEvent(delta=token)


async def _run(
    turn: AgentTurn, ctx: OperationContext, reporter: QueueReporter
) -> AsyncGenerator[AgentEvent, None]:
    task = asyncio.ensure_future(OPERATIONS[turn.operation].run(ctx))
    task.add_done_callback(lambda _: reporter.close())
    try:
        async for event in reporter.events():
            yield event
        outcome = await task
    finally:
        task.cancel()

    yield _citations(outcome.handles)
    if outcome.payload is not None:
        yield OperationResultEvent(operation=turn.operation.value, payload=outcome.payload)
    async for event in _narrate(turn, ctx, outcome):
        yield event


async def run_turn(
    turn: AgentTurn, ctx: OperationContext, reporter: QueueReporter
) -> AsyncGenerator[AgentEvent, None]:
    try:
        async for event in _run(turn, ctx, reporter):
            yield event
    except Exception as exc:
        logger.exception("operation_failed operation=%s", turn.operation.value)
        yield ErrorEvent(message=describe_failure(exc))
        yield AgentDoneEvent(exit_reason="error")
        return
    yield AgentDoneEvent(exit_reason="complete")
