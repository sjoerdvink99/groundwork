from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import QualifierStrength
from groundwork_shared.llm import ChatModel

from groundwork_worker.extraction.document import Extraction, Segment
from groundwork_worker.extraction.warrants import resolve_warrant
from groundwork_worker.llm import as_messages
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.prompts.extraction import build_extraction_prompt
from groundwork_worker.prompts.schemas import ArgumentOutput, ToulminExtractionOutput

_HEDGE_LEXEMES = frozenset(
    {
        "may ",
        "might ",
        "could ",
        "suggest",
        "appear",
        "indicate",
        "possible",
        "likely",
        "presumably",
        "perhaps",
        "seem",
        "tentative",
    }
)


_MIN_CLAIM_WORDS = 5


def is_valid_argument(argument: ArgumentOutput, segment_text: str) -> bool:
    if not argument.grounds:
        return False
    claim_text = argument.claim.text.strip()
    if len(claim_text.split()) < _MIN_CLAIM_WORDS:
        return False
    return claim_text != segment_text.strip()


def apply_semantic_corrections(argument: ArgumentOutput) -> ArgumentOutput:
    qualifier = argument.qualifier
    if (
        qualifier
        and qualifier.strength == QualifierStrength.STRONG
        and any(hedge in argument.claim.text.lower() for hedge in _HEDGE_LEXEMES)
    ):
        qualifier.strength = QualifierStrength.MODERATE
    return argument


async def extract_prose(
    model: ChatModel,
    reasoning: ChatModel,
    max_arguments: int,
    segment: Segment,
    segments: list[Segment],
    corpus_context: CorpusContext | None,
    metrics: RunMetrics,
    opening: str = "",
) -> Extraction:
    prompt = build_extraction_prompt(segment.text, corpus_context, segment.section_path, opening)
    output = await model.structured(as_messages(prompt), ToulminExtractionOutput)
    metrics.count("llm.extract_calls", 1)
    if output is None:
        metrics.count("llm.extract_failures", 1)
        return Extraction(segment=segment, output=None)

    metrics.count(f"passages.{output.passage_kind}", 1)
    output.arguments = [
        apply_semantic_corrections(argument)
        for argument in output.arguments[:max_arguments]
        if is_valid_argument(argument, segment.text)
    ]
    if not output.arguments:
        return Extraction(segment=segment, output=output)

    extraction = Extraction(segment=segment, output=output)
    for index, argument in enumerate(output.arguments):
        extraction.warrants[index] = await resolve_warrant(
            reasoning, argument, segment, segments, corpus_context, metrics
        )
    return extraction
