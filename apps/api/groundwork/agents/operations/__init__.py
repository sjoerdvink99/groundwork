from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from groundwork_shared.enums import OperationType

from groundwork.agents.context import OperationContext
from groundwork.agents.operations.analysis import run_compare, run_summarize, run_trace
from groundwork.agents.operations.evaluation import run_gap, run_stability, run_weakness
from groundwork.agents.operations.generation import run_claim, run_complete, run_rebuttal
from groundwork.agents.operations.grounding import run_evidence, run_impact, run_weigh
from groundwork.agents.operations.inquiry import run_inquiry
from groundwork.agents.outcome import OperationOutcome
from groundwork.agents.prompts import Persona


@dataclass(frozen=True)
class Operation:
    persona: Persona
    run: Callable[[OperationContext], Awaitable[OperationOutcome]]


OPERATIONS: dict[OperationType, Operation] = {
    OperationType.SUMMARIZE: Operation(Persona.ANALYST, run_summarize),
    OperationType.TRACE: Operation(Persona.ANALYST, run_trace),
    OperationType.COMPARE: Operation(Persona.ANALYST, run_compare),
    OperationType.INQUIRE: Operation(Persona.ANALYST, run_inquiry),
    OperationType.GAP: Operation(Persona.EVALUATOR, run_gap),
    OperationType.STABILITY: Operation(Persona.EVALUATOR, run_stability),
    OperationType.WEAKNESS: Operation(Persona.EVALUATOR, run_weakness),
    OperationType.EVIDENCE: Operation(Persona.EVALUATOR, run_evidence),
    OperationType.WEIGH: Operation(Persona.EVALUATOR, run_weigh),
    OperationType.IMPACT: Operation(Persona.EVALUATOR, run_impact),
    OperationType.REBUTTAL: Operation(Persona.GENERATOR, run_rebuttal),
    OperationType.COMPLETE: Operation(Persona.GENERATOR, run_complete),
    OperationType.CLAIM: Operation(Persona.GENERATOR, run_claim),
}
