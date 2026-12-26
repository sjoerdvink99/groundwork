from typing import cast

import pytest
from groundwork.agents.stance import _BATCH_SIZE, _coerce, claim_task, judge_stances
from groundwork.llm.errors import ModelReplyError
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
    def __init__(self, *replies: str | Exception) -> None:
        self._replies = list(replies)
        self.prompts: list[str] = []

    async def complete(self, messages: list[LlmMessage], **_: object) -> str:
        self.prompts.append(messages[-1].content or "")
        reply = self._replies.pop(0) if len(self._replies) > 1 else self._replies[0]
        if isinstance(reply, Exception):
            raise reply
        return reply


def _judged(*positions: int) -> str:
    entries = ", ".join(f'{{"i": {i}, "stance": "support"}}' for i in positions)
    return f"[{entries}]"


async def _judge(provider: _Provider, candidates: list[str], counted: list[int] | None = None):
    [judgments] = await judge_stances(
        [claim_task("a claim")],
        candidates,
        cast(LLMProvider, provider),
        (counted if counted is not None else []).append,
    )
    return judgments


@pytest.mark.parametrize(
    ("reply", "error"),
    [(ConnectionError("down"), ConnectionError), ("I cannot help with that.", ModelReplyError)],
)
async def test_a_failed_classification_is_never_reported_as_neutral_evidence(reply, error):
    with pytest.raises(error):
        await _judge(_Provider(reply), ["(grounds) evidence"])


async def test_null_rationale_is_empty_not_the_word_none():
    reply = '[{"i": 1, "stance": "support", "confidence": null, "rationale": null}]'
    [judgment] = await _judge(_Provider(reply), ["(grounds) evidence"])
    assert judgment is not None
    assert judgment.rationale == ""
    assert judgment.confidence == 0.5


async def test_a_skipped_candidate_is_asked_again():
    provider = _Provider(_judged(1, 3), _judged(1))
    judgments = await _judge(provider, ["one", "two", "three"])
    assert all(judgment is not None for judgment in judgments)
    assert provider.prompts[1].endswith("CANDIDATES:\n1. two")


async def test_a_candidate_skipped_twice_stays_unjudged():
    judgments = await _judge(_Provider(_judged(1), "[]"), ["one", "two"])
    assert judgments[0] is not None
    assert judgments[1] is None


async def test_batches_are_counted_as_they_finish():
    counted: list[int] = []
    everything = _judged(*range(1, _BATCH_SIZE + 1))
    judgments = await _judge(_Provider(everything), ["text"] * (_BATCH_SIZE + 2), counted)
    assert len(judgments) == _BATCH_SIZE + 2
    assert sorted(counted) == [2, _BATCH_SIZE]
