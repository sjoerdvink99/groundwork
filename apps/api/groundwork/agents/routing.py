from dataclasses import dataclass

from groundwork_shared.enums import OperationType

OPERATION_OWNER: dict[OperationType, str] = {
    OperationType.SUMMARIZE: "analyst",
    OperationType.TRACE: "analyst",
    OperationType.COMPARE: "analyst",
    OperationType.INQUIRE: "analyst",
    OperationType.GAP: "evaluator",
    OperationType.STABILITY: "evaluator",
    OperationType.WEAKNESS: "evaluator",
    OperationType.REBUTTAL: "generator",
    OperationType.COMPLETE: "generator",
    OperationType.CLAIM: "generator",
    OperationType.EVIDENCE: "evaluator",
    OperationType.WEIGH: "evaluator",
    OperationType.IMPACT: "evaluator",
}


@dataclass(frozen=True)
class RoutePlan:
    agent_name: str
    operation: OperationType
    reason: str


def route(operation: OperationType) -> RoutePlan:
    return RoutePlan(
        agent_name=OPERATION_OWNER.get(operation, "analyst"),
        operation=operation,
        reason="explicit operation",
    )
