import asyncio
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from groundwork_shared.enums import Stance

from groundwork.agents.parsing import extract_json_array, text_field
from groundwork.llm.errors import ModelReplyError
from groundwork.llm.provider import LLMProvider
from groundwork.llm.types import LlmMessage

_CLAIM_PREVIEW = 220
_BATCH_SIZE = 8
_MAX_PARALLEL_BATCHES = 4
_ATTEMPTS = 2
_VALID = {s.value for s in Stance}

_SYSTEM = (
    "You are a stance classifier for Toulmin argumentation. Each candidate is one component of "
    "an argument in the corpus, prefixed with its Toulmin role in parentheses — (grounds) is "
    "evidence offered for a conclusion, (backing) supports the reasoning behind it, (rebuttal) "
    "is a stated exception or counter-consideration, (claim) is a conclusion someone asserts. "
    "Judge the component on its own content: a rebuttal that undercuts a rival position may "
    "still support the hypothesis. For each candidate, decide its stance toward the "
    "HYPOTHESIS:\n"
    '- "support": if the candidate is true it makes the hypothesis more credible.\n'
    '- "attack": the candidate undermines, contradicts, or rebuts the hypothesis.\n'
    '- "neutral": unrelated, off-topic, or insufficient to bear on the hypothesis.\n'
    "Judge on evidential relevance, not surface wording. Output ONLY a JSON array with one "
    'object per candidate: {"i": <number>, "stance": "support|attack|neutral", '
    '"confidence": <0..1>, "rationale": "<at most 12 words>"}. No prose, no code fences.'
)


_IMPACT_SYSTEM = (
    "You are an evidential-impact classifier for Toulmin argumentation. The analyst has new "
    "EVIDENCE. Each candidate is one component of a corpus argument, prefixed with its Toulmin "
    "role in parentheses. For each candidate, decide how the evidence bears on it:\n"
    '- "support": if the evidence is true it makes the claim more credible (strengthens it).\n'
    '- "attack": the evidence undermines, contradicts, or rebuts the claim (weakens it).\n'
    '- "neutral": the evidence does not bear on the claim.\n'
    "Judge evidential relevance, not surface wording. Output ONLY a JSON array with one "
    'object per candidate: {"i": <number>, "stance": "support|attack|neutral", '
    '"confidence": <0..1>, "rationale": "<at most 12 words>"}. No prose, no code fences.'
)


@dataclass(frozen=True)
class StanceJudgment:
    stance: Stance
    confidence: float
    rationale: str


def _coerce(entry: dict[str, Any]) -> StanceJudgment:
    raw_stance = text_field(entry, "stance").lower()
    stance = Stance(raw_stance) if raw_stance in _VALID else Stance.NEUTRAL
    try:
        confidence = float(entry.get("confidence", 0.5))
    except (TypeError, ValueError):
        confidence = 0.5
    confidence = max(0.0, min(1.0, confidence))
    if stance == Stance.NEUTRAL:
        confidence = 0.0
    rationale = text_field(entry, "rationale")[:200]
    return StanceJudgment(stance=stance, confidence=confidence, rationale=rationale)


_ORGANIZATION_PREAMBLE = (
    "Some candidates are prefixed with an analyst theme in brackets. A theme is the analyst's "
    "framing of what matters; it informs relevance but never decides the stance by itself."
)


def _user_turn(
    subject_label: str, subject_text: str, numbered: str, organization: str | None
) -> str:
    themes = (
        f"{_ORGANIZATION_PREAMBLE}\n\nANALYST THEMES:\n{organization}\n\n" if organization else ""
    )
    return f"{subject_label}: {subject_text.strip()}\n\n{themes}CANDIDATES:\n{numbered}"


def _read_judgments(content: str, count: int) -> dict[int, StanceJudgment] | None:
    parsed = extract_json_array(content)
    if parsed is None:
        return None
    judgments: dict[int, StanceJudgment] = {}
    for entry in parsed:
        if not isinstance(entry, dict):
            continue
        try:
            position = int(entry.get("i", 0))
        except (TypeError, ValueError):
            continue
        if 1 <= position <= count:
            judgments[position - 1] = _coerce(entry)
    return judgments


@dataclass(frozen=True)
class StanceTask:
    system: str
    subject_label: str
    subject_text: str
    organization: str | None = None


async def _judge_batch(
    task: StanceTask, candidates: list[str], provider: LLMProvider
) -> list[StanceJudgment | None]:
    judged: dict[int, StanceJudgment] = {}
    for _ in range(_ATTEMPTS):
        pending = [index for index in range(len(candidates)) if index not in judged]
        if not pending:
            break
        numbered = "\n".join(
            f"{position}. {candidates[index].strip()[:_CLAIM_PREVIEW]}"
            for position, index in enumerate(pending, start=1)
        )
        messages = [
            LlmMessage(role="system", content=task.system),
            LlmMessage(
                role="user",
                content=_user_turn(
                    task.subject_label, task.subject_text, numbered, task.organization
                ),
            ),
        ]
        reply = _read_judgments(await provider.complete(messages, temperature=0.0), len(pending))
        for position, judgment in (reply or {}).items():
            judged[pending[position]] = judgment
    if not judged:
        raise ModelReplyError("no stance could be read from the reply")
    return [judged.get(index) for index in range(len(candidates))]


async def judge_stances(
    tasks: list[StanceTask],
    candidates: list[str],
    provider: LLMProvider,
    on_judged: Callable[[int], None],
) -> list[list[StanceJudgment | None]]:
    slots = asyncio.Semaphore(_MAX_PARALLEL_BATCHES)

    async def judge(task: StanceTask, batch: list[str]) -> list[StanceJudgment | None]:
        async with slots:
            judgments = await _judge_batch(task, batch, provider)
        on_judged(len(batch))
        return judgments

    try:
        async with asyncio.TaskGroup() as group:
            judging = [
                [
                    group.create_task(judge(task, candidates[start : start + _BATCH_SIZE]))
                    for start in range(0, len(candidates), _BATCH_SIZE)
                ]
                for task in tasks
            ]
    except ExceptionGroup as failures:
        raise failures.exceptions[0] from failures
    return [[judgment for batch in batches for judgment in batch.result()] for batches in judging]


def claim_task(claim_text: str, organization: str | None = None) -> StanceTask:
    return StanceTask(_SYSTEM, "HYPOTHESIS", claim_text, organization)


def impact_task(evidence_text: str, organization: str | None = None) -> StanceTask:
    return StanceTask(_IMPACT_SYSTEM, "EVIDENCE", evidence_text, organization)
