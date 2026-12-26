import asyncio
from collections.abc import AsyncGenerator
from typing import Any, cast

import groundwork.agents.runtime as runtime
import pytest
from groundwork.agents.context import AgentTurn, OperationContext
from groundwork.agents.operations import Operation
from groundwork.agents.outcome import OperationOutcome
from groundwork.agents.prompts import Persona
from groundwork.agents.runtime import QueueReporter, run_turn
from groundwork.domain.agent import (
    EVENT_NAMES,
    AgentDoneEvent,
    AgentEvent,
    ErrorEvent,
    MessageDeltaEvent,
    MessageResetEvent,
    OperationResultEvent,
    ReasoningEvent,
)
from groundwork_shared.enums import OperationType, UseCase
from groundwork_shared.llm import ChatModel, ModelReplyError, StreamRestart

from tests.support import operation_context

TURN = AgentTurn(query="Detect gaps", use_case=UseCase.SCIENCE, operation=OperationType.GAP)


class _Narrator:
    async def stream_text(self, messages: list[Any], **_: object) -> AsyncGenerator[str, None]:
        yield "Done."


class _RestartingNarrator:
    async def stream_text(
        self, messages: list[Any], **_: object
    ) -> AsyncGenerator[str | StreamRestart, None]:
        yield "Dropped"
        yield StreamRestart("Another model is answering.")
        yield "Kept"


def _start(
    monkeypatch: pytest.MonkeyPatch, run: Any, narrator: object | None = None
) -> AsyncGenerator[AgentEvent, None]:
    monkeypatch.setitem(runtime.OPERATIONS, OperationType.GAP, Operation(Persona.EVALUATOR, run))
    reporter = QueueReporter()
    ctx = operation_context(model=cast(ChatModel, narrator or _Narrator()), reporter=reporter)
    return run_turn(TURN, ctx, reporter)


async def test_steps_arrive_while_the_operation_is_still_running(monkeypatch):
    release = asyncio.Event()

    async def run(ctx: OperationContext) -> OperationOutcome:
        ctx.reporter.step("Searching")
        await release.wait()
        return OperationOutcome(payload={"type": "gap", "items": []})

    events = _start(monkeypatch, run)
    first = await asyncio.wait_for(anext(events), timeout=1)
    assert first == ReasoningEvent(text="Searching")

    release.set()
    rest = [event async for event in events]
    assert any(isinstance(event, OperationResultEvent) for event in rest)
    assert MessageDeltaEvent(delta="Done.") in rest
    assert rest[-1] == AgentDoneEvent(exit_reason="complete")


async def test_a_restarted_narration_drops_what_came_before(monkeypatch):
    async def run(ctx: OperationContext) -> OperationOutcome:
        return OperationOutcome()

    events = [event async for event in _start(monkeypatch, run, _RestartingNarrator())]
    assert events[1:-1] == [
        MessageDeltaEvent(delta="Dropped"),
        MessageResetEvent(),
        ReasoningEvent(text="Another model is answering."),
        MessageDeltaEvent(delta="Kept"),
    ]


async def test_a_failure_names_its_cause_and_ends_the_stream(monkeypatch):
    async def run(ctx: OperationContext) -> OperationOutcome:
        raise ModelReplyError("unreadable")

    events = [event async for event in _start(monkeypatch, run)]
    assert isinstance(events[0], ErrorEvent)
    assert "could not be read" in events[0].message
    assert events[1:] == [AgentDoneEvent(exit_reason="error")]


async def test_closing_the_stream_cancels_the_operation(monkeypatch):
    cancelled = asyncio.Event()

    async def run(ctx: OperationContext) -> OperationOutcome:
        ctx.reporter.step("Searching")
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            cancelled.set()
            raise
        return OperationOutcome()

    monkeypatch.setitem(runtime.OPERATIONS, OperationType.GAP, Operation(Persona.EVALUATOR, run))
    reporter = QueueReporter()
    events = runtime._run(TURN, operation_context(reporter=reporter), reporter)
    await anext(events)
    await events.aclose()
    await asyncio.wait_for(cancelled.wait(), timeout=1)


def test_every_event_has_a_name():
    assert set(EVENT_NAMES) == set(AgentEvent.__args__)
