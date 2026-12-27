import uuid
from dataclasses import dataclass

from groundwork_shared.enums import LlmProvider
from groundwork_shared.llm import LlmEndpoint

from groundwork.config import settings
from groundwork.domain.estimate import CostRange, ExtractionEstimate
from groundwork.repositories.document import DocumentRepository

CHARS_PER_TOKEN = 4
AVG_SEGMENT_TOKENS = 280

EXTRACT_PROMPT_TOKENS = 700
EXTRACT_OUTPUT_TOKENS = 350
ENHANCE_SHARE = 0.2
ENHANCE_SAMPLES = 3

VERIFY_CALLS_PER_ARGUMENT = 2
VERIFY_INPUT_TOKENS = 500
VERIFY_OUTPUT_TOKENS = 250

GROUNDS_PER_ARGUMENT = 1.5
GROUND_INPUT_TOKENS = 900
GROUND_OUTPUT_TOKENS = 200

CLUSTER_INPUT_TOKENS = 2000
CLUSTER_OUTPUT_TOKENS = 500

ARGUMENTS_PER_COMMUNITY = 20
COMMUNITY_INPUT_TOKENS = 1500
COMMUNITY_OUTPUT_TOKENS = 300

RELATE_PAIR_SHARE = 0.1
RELATE_MAX_PAIRS = 600
RELATE_INPUT_TOKENS = 400
RELATE_OUTPUT_TOKENS = 120

TABLE_SEGMENT_SHARE = 0.08
TABLE_INPUT_TOKENS = 1200
TABLE_OUTPUT_TOKENS = 400

FIGURE_SEGMENT_SHARE = 0.06
FIGURE_READINGS = 3
FIGURE_INPUT_TOKENS = 2200
FIGURE_OUTPUT_TOKENS = 200

COREFER_PAIR_SHARE = 0.04
COREFER_MAX_PAIRS = 400
COREFER_INPUT_TOKENS = 200
COREFER_OUTPUT_TOKENS = 80

YIELD_LOW = 0.35
YIELD_HIGH = 0.7

_MILLION = 1_000_000

PRICES: dict[str, tuple[float, float]] = {
    "gpt-4o-mini": (0.15, 0.60),
    "gpt-4o": (2.50, 10.00),
    "gpt-4.1": (2.00, 8.00),
    "gpt-4.1-mini": (0.40, 1.60),
    "gpt-4.1-nano": (0.10, 0.40),
}


@dataclass(frozen=True)
class Workload:
    segments: int
    calls: int
    input_tokens: int
    output_tokens: int


def _workload(segments: int, yield_rate: float) -> Workload:
    tables = round(segments * TABLE_SEGMENT_SHARE)
    figure_readings = round(segments * FIGURE_SEGMENT_SHARE) * FIGURE_READINGS
    arguments = round(segments * yield_rate) + tables
    grounds = round(arguments * GROUNDS_PER_ARGUMENT)
    enhance_calls = round(arguments * ENHANCE_SHARE * ENHANCE_SAMPLES)
    communities = arguments // ARGUMENTS_PER_COMMUNITY
    relate_pairs = min(RELATE_MAX_PAIRS, round(arguments * (arguments - 1) / 2 * RELATE_PAIR_SHARE))
    verify_calls = arguments * VERIFY_CALLS_PER_ARGUMENT
    cluster_calls = 1 if arguments else 0
    corefer_pairs = min(
        COREFER_MAX_PAIRS, round(arguments * (arguments - 1) / 2 * COREFER_PAIR_SHARE)
    )

    calls = (
        segments
        + tables
        + figure_readings
        + enhance_calls
        + verify_calls
        + grounds
        + cluster_calls
        + communities
        + relate_pairs
        + corefer_pairs
    )

    input_tokens = (
        segments * (EXTRACT_PROMPT_TOKENS + AVG_SEGMENT_TOKENS)
        + tables * TABLE_INPUT_TOKENS
        + figure_readings * FIGURE_INPUT_TOKENS
        + corefer_pairs * COREFER_INPUT_TOKENS
        + enhance_calls * EXTRACT_PROMPT_TOKENS
        + verify_calls * VERIFY_INPUT_TOKENS
        + grounds * GROUND_INPUT_TOKENS
        + cluster_calls * CLUSTER_INPUT_TOKENS
        + communities * COMMUNITY_INPUT_TOKENS
        + relate_pairs * RELATE_INPUT_TOKENS
    )

    output_tokens = (
        segments * EXTRACT_OUTPUT_TOKENS
        + tables * TABLE_OUTPUT_TOKENS
        + figure_readings * FIGURE_OUTPUT_TOKENS
        + corefer_pairs * COREFER_OUTPUT_TOKENS
        + enhance_calls * EXTRACT_OUTPUT_TOKENS
        + verify_calls * VERIFY_OUTPUT_TOKENS
        + grounds * GROUND_OUTPUT_TOKENS
        + cluster_calls * CLUSTER_OUTPUT_TOKENS
        + communities * COMMUNITY_OUTPUT_TOKENS
        + relate_pairs * RELATE_OUTPUT_TOKENS
    )

    return Workload(segments, calls, input_tokens, output_tokens)


def _cost(workload: Workload, model: str) -> float | None:
    price = PRICES.get(model)
    if price is None:
        return None
    input_price, output_price = price
    return (workload.input_tokens * input_price + workload.output_tokens * output_price) / _MILLION


async def estimate_extraction(
    corpus_id: uuid.UUID, config: LlmEndpoint, repo: DocumentRepository
) -> ExtractionEstimate:
    documents = await repo.list_by_corpus(corpus_id)
    char_count = sum(d.char_count for d in documents)
    unmeasured = sum(1 for d in documents if d.char_count == 0)
    segments = round(char_count / CHARS_PER_TOKEN / AVG_SEGMENT_TOKENS)

    low = _workload(segments, YIELD_LOW)
    high = _workload(segments, YIELD_HIGH)
    metered = config.provider is LlmProvider.OPENAI
    cost_low = _cost(low, config.model) if metered else None
    cost_high = _cost(high, config.model) if metered else None

    costs = {
        model: CostRange(low=_cost(low, model) or 0.0, high=_cost(high, model) or 0.0)
        for model in PRICES
    }

    return ExtractionEstimate(
        provider=config.provider,
        model=config.model,
        priced=not metered or config.model in PRICES,
        document_count=len(documents),
        unmeasured_documents=unmeasured,
        char_count=char_count,
        segments=segments,
        llm_calls=high.calls,
        input_tokens=high.input_tokens,
        output_tokens=high.output_tokens,
        cost_low=cost_low,
        cost_high=cost_high,
        openai_default_model=settings.openai_override_model,
        costs=costs,
    )
