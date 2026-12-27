import uuid

import pytest
from groundwork_shared.enums import ValidationStatus
from groundwork_shared.models import ArgumentModel, WarrantModel
from groundwork_worker.prompts.schemas import (
    CriticalQuestionResult,
    CriticalQuestionsOutput,
    WarrantVerificationOutput,
)
from groundwork_worker.prompts.use_cases import USE_CASE_EXAMPLES
from groundwork_worker.tasks.verify import _apply_critical_questions, _apply_verification

PASSED = CriticalQuestionResult(passed=True)


def _warrant(status: ValidationStatus = ValidationStatus.CONFIRMED) -> WarrantModel:
    return WarrantModel(
        id=uuid.uuid4(),
        text="Tighter binding raises potency.",
        reasoning_trace="Sound.",
        validation_status=str(status),
    )


@pytest.mark.parametrize(
    ("is_valid", "refined", "status", "text"),
    [
        (True, None, ValidationStatus.CONFIRMED, "Tighter binding raises potency."),
        (False, None, ValidationStatus.REJECTED, "Tighter binding raises potency."),
        (False, "Affinity limits potency.", ValidationStatus.MODIFIED, "Affinity limits potency."),
    ],
)
def test_a_warrant_changes_only_when_a_replacement_is_given(
    is_valid: bool, refined: str | None, status: ValidationStatus, text: str
) -> None:
    warrant = _warrant()
    verdict = WarrantVerificationOutput(
        is_valid=is_valid, reasoning="Because.", refined_warrant=refined
    )
    _apply_verification(warrant, ArgumentModel(rebuttals=[]), verdict)
    assert (warrant.validation_status, warrant.text) == (status, text)


def test_failed_critical_questions_are_kept_with_the_reasoning() -> None:
    warrant = _warrant()
    failed = CriticalQuestionResult(passed=False, issue="One cell line only.")
    _apply_critical_questions(
        warrant,
        CriticalQuestionsOutput(
            data_adequacy=failed,
            warrant_validity=PASSED,
            backing_sufficiency=PASSED,
            grounds_claim_entailment=PASSED,
        ),
    )
    assert "One cell line only." in warrant.reasoning_trace
    assert warrant.text == "Tighter binding raises potency."


@pytest.mark.parametrize("examples", USE_CASE_EXAMPLES.values())
def test_examples_never_teach_a_rebuttal_the_passage_does_not_state(examples: str) -> None:
    rebuttals = [line for line in examples.splitlines() if line.startswith("- Rebuttal:")]
    assert rebuttals
    assert set(rebuttals) == {"- Rebuttal: none, because the passage states none"}
