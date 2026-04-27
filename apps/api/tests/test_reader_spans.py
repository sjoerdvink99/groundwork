import uuid

from groundwork.domain.entities import ReaderSpan
from groundwork.repositories.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    SegmentModel,
    WarrantModel,
)
from groundwork.services.argument import _non_overlapping, _spans_within

TEXT = "Coverage rose sharply and incidence fell."
OFFSET = 1000


def segment() -> SegmentModel:
    return SegmentModel(
        id=uuid.uuid4(),
        document_id=uuid.uuid4(),
        ordinal=0,
        kind="prose",
        text=TEXT,
        char_start=OFFSET,
        char_end=OFFSET + len(TEXT),
        section_path=["Results"],
        block_ids=[0],
    )


def argument(**components) -> ArgumentModel:
    record = ArgumentModel(
        id=uuid.uuid4(),
        document_id=uuid.uuid4(),
        corpus_id=uuid.uuid4(),
        claim_key="k",
    )
    record.segment = components.pop("segment", segment())
    for relationship in ("claims", "grounds", "warrants", "backings", "qualifiers", "rebuttals"):
        setattr(record, relationship, components.get(relationship, []))
    return record


def claim(start: int | None, end: int | None) -> ClaimModel:
    return ClaimModel(
        id=uuid.uuid4(),
        argument_id=uuid.uuid4(),
        text="c",
        claim_type="empirical",
        quote_start=start,
        quote_end=end,
    )


def test_absolute_offsets_become_segment_relative():
    spans = _spans_within(argument(claims=[claim(OFFSET, OFFSET + 13)]))

    assert len(spans) == 1
    assert (spans[0].start, spans[0].end) == (0, 13)
    assert TEXT[spans[0].start : spans[0].end] == "Coverage rose"


def test_components_without_a_located_quote_are_skipped():
    assert _spans_within(argument(claims=[claim(None, None)])) == []


def test_offsets_outside_the_segment_are_skipped():
    assert _spans_within(argument(claims=[claim(2000, 2010)])) == []


def test_offsets_running_past_the_segment_end_are_skipped():
    assert _spans_within(argument(claims=[claim(OFFSET + 30, OFFSET + 200)])) == []


def test_an_argument_without_a_segment_yields_nothing():
    assert _spans_within(argument(segment=None, claims=[claim(OFFSET, OFFSET + 5)])) == []


def test_every_component_kind_is_highlighted():
    record = argument(
        claims=[claim(OFFSET, OFFSET + 8)],
        grounds=[
            GroundsModel(
                id=uuid.uuid4(),
                argument_id=uuid.uuid4(),
                text="g",
                grounds_type="statistical",
                quote_start=OFFSET + 9,
                quote_end=OFFSET + 13,
            )
        ],
        warrants=[
            WarrantModel(
                id=uuid.uuid4(),
                argument_id=uuid.uuid4(),
                text="w",
                warrant_type="causal",
                quote_start=OFFSET + 14,
                quote_end=OFFSET + 20,
            )
        ],
        backings=[
            BackingModel(
                id=uuid.uuid4(),
                argument_id=uuid.uuid4(),
                text="b",
                quote_start=OFFSET + 21,
                quote_end=OFFSET + 24,
            )
        ],
        qualifiers=[
            QualifierModel(
                id=uuid.uuid4(),
                argument_id=uuid.uuid4(),
                text="q",
                strength="strong",
                quote_start=OFFSET + 25,
                quote_end=OFFSET + 29,
            )
        ],
        rebuttals=[
            RebuttalModel(
                id=uuid.uuid4(),
                argument_id=uuid.uuid4(),
                text="r",
                rebuttal_type="rebutting",
                quote_start=OFFSET + 30,
                quote_end=OFFSET + 34,
            )
        ],
    )
    assert len(_spans_within(record)) == 6


def test_overlapping_spans_are_reduced_to_a_non_overlapping_run():
    spans = [
        ReaderSpan(component_id=uuid.uuid4(), component_type="claim", start=0, end=20),
        ReaderSpan(component_id=uuid.uuid4(), component_type="grounds", start=5, end=15),
        ReaderSpan(component_id=uuid.uuid4(), component_type="warrant", start=25, end=30),
    ]
    assert [(span.start, span.end) for span in _non_overlapping(spans)] == [(0, 20), (25, 30)]


def test_non_overlapping_prefers_the_longer_span_at_a_shared_start():
    spans = [
        ReaderSpan(component_id=uuid.uuid4(), component_type="grounds", start=0, end=5),
        ReaderSpan(component_id=uuid.uuid4(), component_type="claim", start=0, end=12),
    ]
    assert [(span.start, span.end) for span in _non_overlapping(spans)] == [(0, 12)]
