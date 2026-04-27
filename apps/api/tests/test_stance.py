from groundwork.agents.stance import _coerce
from groundwork_shared.enums import Stance


def test_neutral_judgments_are_forced_to_zero_confidence():
    judgment = _coerce({"i": 1, "stance": "neutral", "confidence": 0.9, "rationale": "unrelated"})
    assert judgment.stance == Stance.NEUTRAL
    assert judgment.confidence == 0.0


def test_unknown_stance_falls_back_to_neutral():
    assert _coerce({"i": 1, "stance": "sideways"}).stance == Stance.NEUTRAL


def test_confidence_is_clamped_into_range():
    assert _coerce({"i": 1, "stance": "support", "confidence": 5}).confidence == 1.0
    assert _coerce({"i": 1, "stance": "support", "confidence": "nope"}).confidence == 0.5
