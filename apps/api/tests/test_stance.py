from typing import cast

import pytest
from groundwork.agents.stance import StanceClassificationError, _coerce, classify_stances
from groundwork.llm.provider import LLMProvider
from groundwork.llm.types import LlmMessage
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


class _Provider:
    def __init__(self, reply: str | Exception) -> None:
        self._reply = reply

    async def complete(self, messages: list[LlmMessage], **_: object) -> str:
        if isinstance(self._reply, Exception):
            raise self._reply
        return self._reply


async def test_a_failed_classification_is_never_reported_as_neutral_evidence():
    for reply in (ConnectionError("down"), "I cannot help with that."):
        provider = cast(LLMProvider, _Provider(reply))
        with pytest.raises((ConnectionError, StanceClassificationError)):
            await classify_stances("a claim", ["(grounds) evidence"], provider)


async def test_null_rationale_is_empty_not_the_word_none():
    reply = '[{"i": 1, "stance": "support", "confidence": null, "rationale": null}]'
    provider = cast(LLMProvider, _Provider(reply))
    [judgment] = await classify_stances("a claim", ["(grounds) evidence"], provider)
    assert judgment.rationale == ""
    assert judgment.confidence == 0.5
