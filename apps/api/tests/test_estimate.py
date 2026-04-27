import uuid
from dataclasses import dataclass

from groundwork.config import settings
from groundwork.infrastructure.llm_session import SlotConfig
from groundwork.services.estimate import (
    AVG_SEGMENT_TOKENS,
    CHARS_PER_TOKEN,
    PRICES,
    YIELD_HIGH,
    YIELD_LOW,
    _workload,
    estimate_extraction,
)
from groundwork_shared.enums import LlmProvider


@dataclass
class _Doc:
    char_count: int


class _Repo:
    def __init__(self, docs: list[_Doc]) -> None:
        self._docs = docs

    async def list_by_corpus(self, corpus_id: uuid.UUID) -> list[_Doc]:
        return self._docs


def _local() -> SlotConfig:
    return SlotConfig(
        provider=LlmProvider.LOCAL, base_url="http://localhost:11434/v1", model="llama3.1:8b"
    )


def _openai(model: str = "gpt-4o-mini") -> SlotConfig:
    return SlotConfig(
        provider=LlmProvider.OPENAI,
        base_url=settings.openai_override_base_url,
        model=model,
        api_key="sk-x",
    )


async def test_local_provider_has_no_cost() -> None:
    repo = _Repo([_Doc(80_000), _Doc(40_000)])
    estimate = await estimate_extraction(uuid.uuid4(), _local(), repo)  # type: ignore[arg-type]

    assert estimate.cost_low is None
    assert estimate.cost_high is None
    assert estimate.priced is True
    assert estimate.char_count == 120_000
    assert estimate.document_count == 2
    assert estimate.segments == round(120_000 / CHARS_PER_TOKEN / AVG_SEGMENT_TOKENS)


async def test_openai_cost_is_a_nonzero_range() -> None:
    repo = _Repo([_Doc(200_000)])
    estimate = await estimate_extraction(uuid.uuid4(), _openai(), repo)  # type: ignore[arg-type]

    assert estimate.cost_low is not None and estimate.cost_high is not None
    assert 0 < estimate.cost_low < estimate.cost_high
    assert estimate.priced is True


async def test_unpriced_model_reports_tokens_but_no_cost() -> None:
    repo = _Repo([_Doc(50_000)])
    estimate = await estimate_extraction(uuid.uuid4(), _openai("some-future-model"), repo)  # type: ignore[arg-type]

    assert estimate.priced is False
    assert estimate.cost_low is None
    assert estimate.input_tokens > 0
    assert estimate.output_tokens > 0


async def test_empty_corpus_is_all_zeroes() -> None:
    estimate = await estimate_extraction(uuid.uuid4(), _openai(), _Repo([]))  # type: ignore[arg-type]

    assert estimate.document_count == 0
    assert estimate.segments == 0
    assert estimate.llm_calls == 0
    assert estimate.cost_low == 0.0


async def test_unmeasured_documents_are_counted_and_excluded() -> None:
    repo = _Repo([_Doc(60_000), _Doc(0), _Doc(0)])
    estimate = await estimate_extraction(uuid.uuid4(), _local(), repo)  # type: ignore[arg-type]

    assert estimate.document_count == 3
    assert estimate.unmeasured_documents == 2
    assert estimate.char_count == 60_000


async def test_cost_scales_with_corpus_size() -> None:
    small = await estimate_extraction(uuid.uuid4(), _openai(), _Repo([_Doc(50_000)]))  # type: ignore[arg-type]
    large = await estimate_extraction(uuid.uuid4(), _openai(), _Repo([_Doc(500_000)]))  # type: ignore[arg-type]

    assert small.cost_high is not None and large.cost_high is not None
    assert large.cost_high > small.cost_high
    assert large.segments > small.segments


def test_workload_grows_with_yield_rate() -> None:
    low = _workload(200, YIELD_LOW)
    high = _workload(200, YIELD_HIGH)

    assert low.segments == high.segments == 200
    assert high.calls > low.calls
    assert high.input_tokens > low.input_tokens
    assert high.output_tokens > low.output_tokens


async def test_costs_are_offered_for_every_priced_model_regardless_of_slot() -> None:
    repo = _Repo([_Doc(200_000)])
    estimate = await estimate_extraction(uuid.uuid4(), _local(), repo)  # type: ignore[arg-type]

    assert set(estimate.costs) == set(PRICES)
    assert estimate.openai_default_model == settings.openai_override_model
    for model, price in estimate.costs.items():
        assert 0 < price.low < price.high, model


async def test_preview_costs_rank_with_model_price() -> None:
    repo = _Repo([_Doc(200_000)])
    estimate = await estimate_extraction(uuid.uuid4(), _local(), repo)  # type: ignore[arg-type]

    assert estimate.costs["gpt-4o-mini"].high < estimate.costs["gpt-4o"].high
    assert estimate.costs["gpt-4.1-nano"].high < estimate.costs["gpt-4.1-mini"].high


async def test_empty_corpus_offers_zeroed_preview_costs() -> None:
    estimate = await estimate_extraction(uuid.uuid4(), _local(), _Repo([]))  # type: ignore[arg-type]

    assert set(estimate.costs) == set(PRICES)
    assert all(p.low == 0.0 and p.high == 0.0 for p in estimate.costs.values())


def test_every_priced_model_has_input_cheaper_than_output() -> None:
    for model, (input_price, output_price) in PRICES.items():
        assert input_price > 0, model
        assert output_price >= input_price, model
