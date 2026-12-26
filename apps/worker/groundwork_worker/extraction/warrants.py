import asyncio

from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import (
    ExtractionMethod,
)
from groundwork_shared.llm import ChatModel

from groundwork_worker.extraction.document import Segment
from groundwork_worker.llm import as_messages
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.prompts.community_summary import build_implicit_warrant_prompt
from groundwork_worker.prompts.schemas import (
    ArgumentOutput,
    ImplicitWarrantOutput,
    WarrantOutput,
)

_WARRANT_AGREE_THRESHOLD = 0.5
_WARRANT_SAMPLES = 3
_ENHANCE_CONTEXT_RADIUS = 2
_THIN_REASONING_WORDS = 15


async def resolve_warrant(
    model: ChatModel,
    argument: ArgumentOutput,
    segment: Segment,
    segments: list[Segment],
    corpus_context: CorpusContext | None,
    metrics: RunMetrics,
) -> WarrantOutput | ImplicitWarrantOutput | None:
    warrant = argument.warrant
    if warrant is None:
        return None
    thin = len(warrant.reasoning_trace.split()) < _THIN_REASONING_WORDS
    if warrant.extraction_method != ExtractionMethod.INFERRED or not thin or not argument.grounds:
        return warrant

    index = next((i for i, other in enumerate(segments) if other.ordinal == segment.ordinal), 0)
    start = max(0, index - _ENHANCE_CONTEXT_RADIUS)
    end = min(len(segments), index + _ENHANCE_CONTEXT_RADIUS + 1)
    context_segments = [segments[j].text for j in range(start, end) if j != index]

    enhanced = await _enhance_with_consistency(
        model=model,
        claim=argument.claim.text,
        claim_type=str(argument.claim.claim_type),
        grounds=[item.text for item in argument.grounds],
        context_segments=context_segments,
        corpus_context=corpus_context,
        metrics=metrics,
    )
    if enhanced:
        metrics.count("warrants.enhanced", 1)
    return enhanced or warrant


def word_overlap(a: str, b: str) -> float:
    words_a = set(a.lower().split())
    words_b = set(b.lower().split())
    return len(words_a & words_b) / max(len(words_a | words_b), 1)


async def _enhance_with_consistency(
    model: ChatModel,
    claim: str,
    claim_type: str,
    grounds: list[str],
    context_segments: list[str],
    corpus_context: CorpusContext | None,
    metrics: RunMetrics,
) -> ImplicitWarrantOutput | None:
    drawn = await asyncio.gather(
        *(
            _enhance_implicit_warrant(
                model=model,
                claim=claim,
                claim_type=claim_type,
                grounds=grounds,
                context_segments=context_segments,
                corpus_context=corpus_context,
                temperature=0.3,
            )
            for _ in range(_WARRANT_SAMPLES)
        )
    )
    metrics.count("llm.warrant_enhance_calls", _WARRANT_SAMPLES)
    samples = [sample for sample in drawn if sample]
    if not samples:
        return None
    if len(samples) == 1:
        return samples[0]

    def agreement(candidate: ImplicitWarrantOutput) -> float:
        return sum(
            word_overlap(candidate.text, other.text) for other in samples if other is not candidate
        )

    best = max(samples, key=agreement)
    if agreement(best) / (len(samples) - 1) >= _WARRANT_AGREE_THRESHOLD:
        return best
    return samples[0]


async def _enhance_implicit_warrant(
    model: ChatModel,
    claim: str,
    claim_type: str,
    grounds: list[str],
    context_segments: list[str],
    corpus_context: CorpusContext | None = None,
    temperature: float = 0.0,
) -> ImplicitWarrantOutput | None:
    prompt = build_implicit_warrant_prompt(
        claim, claim_type, grounds, context_segments, corpus_context
    )
    return await model.structured(
        as_messages(prompt), ImplicitWarrantOutput, temperature=temperature
    )
