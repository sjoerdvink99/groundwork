from groundwork.agents.routing import OPERATION_OWNER, route
from groundwork_shared.enums import OperationType


def test_every_operation_has_an_owner():
    assert set(OPERATION_OWNER) == set(OperationType)


def test_route_analyse_operations_to_analyst():
    for op in (
        OperationType.SUMMARIZE,
        OperationType.TRACE,
        OperationType.COMPARE,
        OperationType.INQUIRE,
    ):
        assert route(op).agent_name == "analyst"


def test_route_evaluate_operations_to_evaluator():
    for op in (
        OperationType.GAP,
        OperationType.STABILITY,
        OperationType.WEAKNESS,
        OperationType.EVIDENCE,
        OperationType.WEIGH,
        OperationType.IMPACT,
    ):
        assert route(op).agent_name == "evaluator"


def test_route_generate_operations_to_generator():
    for op in (OperationType.REBUTTAL, OperationType.COMPLETE, OperationType.CLAIM):
        assert route(op).agent_name == "generator"


def test_route_carries_the_operation():
    plan = route(OperationType.GAP)
    assert plan.operation == OperationType.GAP
    assert plan.reason == "explicit operation"
