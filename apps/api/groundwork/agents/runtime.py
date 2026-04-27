import json
import logging
import time
from collections.abc import AsyncGenerator
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID

from groundwork_shared.enums import OperationType

from groundwork.agents.context import AgentContext
from groundwork.agents.handles import Handle, HandleTable, validate_handles
from groundwork.agents.hypothesis import run_hypothesis_operation, run_impact_operation
from groundwork.agents.operations import run_operation
from groundwork.agents.prompts import narration_system
from groundwork.agents.routing import route
from groundwork.config import settings
from groundwork.domain.agent import (
    AgentDoneEvent,
    AgentEndEvent,
    AgentStartEvent,
    CitationHandle,
    CitationMapEvent,
    ErrorEvent,
    MessageDeltaEvent,
    OperationResultEvent,
    ReasoningEvent,
    RouteEvent,
    SearchResultEvent,
)
from groundwork.llm.provider import LLMProvider
from groundwork.llm.types import LlmMessage

logger = logging.getLogger(__name__)

_SYNTHESIS_NUDGE = (
    "Write the grounded answer now. Lead with the finding, in 2-5 short sentences (or at most "
    "5 tight bullets when comparing items). The analyst already sees the computed figures on "
    "the result card - interpret them, do not restate them. No preamble, no headings, no "
    "closing summary. Cite each component inline with its handle in square brackets, e.g. "
    "[A1.W] for a specific component or [A1] for the whole argument. Use only handles that "
    "appear in the context above; never invent handles."
)

_INQUIRE_NUDGE = (
    "Answer the analyst's question now, grounded strictly in the arguments above. Be concise: "
    "a few tight sentences, or at most 5 short numbered steps when the question asks for a plan. "
    "No preamble, no restating the question, no closing summary. Back every point you make with "
    "an inline citation to the specific component it rests on, in square brackets - [A1.W] for a "
    "component, [A1] for a whole argument; an answer with no citations is not acceptable. Use "
    "only handles that appear in the context above; never invent one. If the arguments do not "
    "address the question, say so in one sentence instead of guessing."
)


def _synthesis_nudge(operation: OperationType) -> str:
    if operation == OperationType.INQUIRE:
        return _INQUIRE_NUDGE
    return _SYNTHESIS_NUDGE


@dataclass
class _Result:
    argument_ids: list[UUID] = field(default_factory=list)


class _EventStream:
    def __init__(self) -> None:
        self._seq = 0

    def emit(self, event_type: str, payload: Any) -> str:
        self._seq += 1
        data = (
            payload.model_dump_json()
            if hasattr(payload, "model_dump_json")
            else json.dumps(payload)
        )
        return f"id: {self._seq}\nevent: {event_type}\ndata: {data}\n\n"


def _objective(ctx: AgentContext, operation: OperationType) -> str:
    if operation == OperationType.INQUIRE:
        return f"Question: {ctx.hint or ctx.query}"
    base = f"Operation: {operation.value}\n\nQuery: {ctx.query}"
    if ctx.hint:
        return f"{base}\n\nDirection: {ctx.hint}"
    return base


def _citation_event(table: HandleTable) -> CitationMapEvent:
    return CitationMapEvent(handles=[CitationHandle(**entry) for entry in table.to_payload()])


def _merge_cited_ids(cited: list[Handle], fallback: list[UUID]) -> list[UUID]:
    ids: list[UUID] = []
    for handle in cited:
        if handle.argument_id not in ids:
            ids.append(handle.argument_id)
    return ids or list(fallback)


class AgentRuntime:
    def __init__(self, provider: LLMProvider) -> None:
        self._provider = provider

    async def run(self, ctx: AgentContext) -> AsyncGenerator[str, None]:
        stream = _EventStream()
        start_ms = int(time.time() * 1000)

        if ctx.operation is None:
            yield stream.emit("error", ErrorEvent(message="An explicit operation is required."))
            yield stream.emit(
                "agent.done",
                AgentDoneEvent(argument_ids=[], elapsed_ms=0, exit_reason="error"),
            )
            return

        try:
            plan = route(ctx.operation)
            yield stream.emit(
                "route",
                RouteEvent(
                    agent=plan.agent_name,
                    operation=plan.operation.value,
                    reason=plan.reason,
                ),
            )

            result = _Result()
            async for frame in self._run_operation(
                ctx, plan.agent_name, plan.operation, stream, result
            ):
                yield frame

            elapsed = int(time.time() * 1000) - start_ms
            yield stream.emit(
                "agent.done",
                AgentDoneEvent(
                    argument_ids=[str(uid) for uid in result.argument_ids],
                    elapsed_ms=elapsed,
                    exit_reason="complete",
                    steps_completed=1,
                ),
            )
        except Exception as exc:
            logger.error("agent_runtime_error: %s", exc, exc_info=True)
            elapsed = int(time.time() * 1000) - start_ms
            yield stream.emit("error", ErrorEvent(message="An unexpected error occurred."))
            yield stream.emit(
                "agent.done",
                AgentDoneEvent(argument_ids=[], elapsed_ms=elapsed, exit_reason="error"),
            )

    async def _run_operation(
        self,
        ctx: AgentContext,
        agent_name: str,
        operation: OperationType,
        stream: _EventStream,
        result: _Result,
    ) -> AsyncGenerator[str, None]:
        yield stream.emit("agent.start", AgentStartEvent(agent=agent_name))

        if operation in {OperationType.EVIDENCE, OperationType.WEIGH}:
            outcome = await run_hypothesis_operation(
                operation, ctx.op_ctx.authored_claims, ctx.op_ctx, self._provider
            )
        elif operation == OperationType.IMPACT:
            outcome = await run_impact_operation(
                ctx.op_ctx.authored_claims, ctx.op_ctx, self._provider
            )
        else:
            outcome = await run_operation(operation, ctx.op_ctx, self._provider, ctx.hint)

        for step in outcome.reasoning:
            yield stream.emit("reasoning", ReasoningEvent(agent=agent_name, text=step))

        if outcome.argument_ids:
            yield stream.emit(
                "search_result",
                SearchResultEvent(argument_ids=[str(uid) for uid in outcome.argument_ids]),
            )

        yield stream.emit("citation_map", _citation_event(outcome.handles))

        if outcome.payload is not None:
            yield stream.emit(
                "operation.result",
                OperationResultEvent(operation=operation.value, payload=outcome.payload),
            )

        messages: list[LlmMessage] = [
            LlmMessage(role="system", content=narration_system(agent_name, ctx.use_case)),
        ]
        if outcome.handles.context_text:
            messages.append(
                LlmMessage(
                    role="system",
                    content=f"Selected arguments:\n\n{outcome.handles.context_text}",
                )
            )
        if outcome.results_context:
            messages.append(
                LlmMessage(role="system", content=f"Computed results:\n\n{outcome.results_context}")
            )
        messages.append(LlmMessage(role="user", content=_objective(ctx, operation)))
        messages.append(LlmMessage(role="user", content=_synthesis_nudge(operation)))

        sink: list[str] = []
        gen = await self._provider.stream_text(
            messages, temperature=settings.agent_synthesis_temperature
        )
        async for token in gen:
            sink.append(token)
            yield stream.emit("message.delta", MessageDeltaEvent(delta=token))

        yield stream.emit("agent.end", AgentEndEvent(agent=agent_name))

        cited = validate_handles("".join(sink), outcome.handles)
        result.argument_ids = _merge_cited_ids(cited, outcome.argument_ids)
