from dataclasses import dataclass

from groundwork_shared.enums import Stance

from groundwork.agents.parsing import extract_json_array, text_field
from groundwork.llm.provider import LLMProvider
from groundwork.llm.types import LlmMessage

_CLAIM_PREVIEW = 220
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


class StanceClassificationError(RuntimeError):
    pass


@dataclass(frozen=True)
class StanceJudgment:
    stance: Stance
    confidence: float
    rationale: str


def _neutral(rationale: str = "Unclassified; treated as neutral.") -> StanceJudgment:
    return StanceJudgment(stance=Stance.NEUTRAL, confidence=0.0, rationale=rationale)


def _coerce(entry: dict) -> StanceJudgment:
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


async def _classify(
    system: str,
    subject_label: str,
    subject_text: str,
    candidates: list[str],
    provider: LLMProvider,
    organization: str | None = None,
) -> list[StanceJudgment]:
    if not candidates:
        return []

    numbered = "\n".join(
        f"{i}. {c.strip()[:_CLAIM_PREVIEW]}" for i, c in enumerate(candidates, start=1)
    )
    if organization:
        numbered = (
            f"{_ORGANIZATION_PREAMBLE}\n\nANALYST THEMES:\n{organization}\n\n"
            f"CANDIDATES:\n{numbered}"
        )
    else:
        numbered = f"CANDIDATES:\n{numbered}"

    messages = [
        LlmMessage(role="system", content=system),
        LlmMessage(
            role="user",
            content=f"{subject_label}: {subject_text.strip()}\n\n{numbered}",
        ),
    ]

    content = await provider.complete(messages, temperature=0.0)
    parsed = extract_json_array(content)
    if parsed is None:
        raise StanceClassificationError(f"unparseable stance reply: {content[:200]!r}")

    by_index: dict[int, StanceJudgment] = {}
    for entry in parsed:
        if not isinstance(entry, dict):
            continue
        try:
            idx = int(entry.get("i", 0))
        except (TypeError, ValueError):
            continue
        if 1 <= idx <= len(candidates):
            by_index[idx] = _coerce(entry)

    return [by_index.get(i, _neutral()) for i in range(1, len(candidates) + 1)]


async def classify_stances(
    hypothesis_text: str,
    candidates: list[str],
    provider: LLMProvider,
    organization: str | None = None,
) -> list[StanceJudgment]:
    return await _classify(
        _SYSTEM, "HYPOTHESIS", hypothesis_text, candidates, provider, organization
    )


async def classify_impacts(
    evidence_text: str,
    candidates: list[str],
    provider: LLMProvider,
    organization: str | None = None,
) -> list[StanceJudgment]:
    return await _classify(
        _IMPACT_SYSTEM, "EVIDENCE", evidence_text, candidates, provider, organization
    )
