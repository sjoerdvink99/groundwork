import pytest
from groundwork_shared.components import claim_key
from groundwork_shared.enums import (
    ClaimType,
    GroundsType,
    QualifierStrength,
    RelationSource,
    WarrantType,
)
from groundwork_worker.extraction.passages import apply_semantic_corrections, is_valid_argument
from groundwork_worker.extraction.storage import backing_source
from groundwork_worker.extraction.warrants import word_overlap
from groundwork_worker.prompts.schemas import (
    ArgumentOutput,
    BackingOutput,
    ClaimOutput,
    GroundsOutput,
    QualifierOutput,
    WarrantOutput,
)


def make_argument(
    claim_text: str = "Carbon emissions are rising steadily each year",
    claim_type: ClaimType = ClaimType.EMPIRICAL,
    qualifier_strength: QualifierStrength | None = None,
    warrant_trace: str | None = None,
) -> ArgumentOutput:
    qualifier = (
        QualifierOutput(text="probably", quote="probably", strength=qualifier_strength)
        if qualifier_strength is not None
        else None
    )
    warrant = (
        WarrantOutput(
            text="Rising emissions indicate warming",
            warrant_type=WarrantType.CAUSAL,
            reasoning_trace=warrant_trace,
        )
        if warrant_trace is not None
        else None
    )
    return ArgumentOutput(
        claim=ClaimOutput(text=claim_text, quote=claim_text, claim_type=claim_type),
        qualifier=qualifier,
        grounds=[
            GroundsOutput(
                text="Emissions rose 2% in 2023",
                quote="rose 2% in 2023",
                grounds_type=GroundsType.STATISTICAL,
            )
        ],
        warrant=warrant,
    )


def test_a_claim_without_evidence_is_rejected():
    argument = make_argument()
    segment = "Emissions rose 2% in 2023, so they are rising steadily."
    assert is_valid_argument(argument, segment) is True
    argument.grounds = []
    assert is_valid_argument(argument, segment) is False


def test_short_claim_is_rejected():
    assert is_valid_argument(make_argument("Short claim text"), "A much longer segment") is False


def test_claim_echoing_the_whole_segment_is_rejected():
    text = "Carbon emissions have increased dramatically over the past decade"
    assert is_valid_argument(make_argument(text), text) is False


def test_claim_echoing_the_segment_with_padding_is_rejected():
    text = "Carbon emissions have increased dramatically"
    assert is_valid_argument(make_argument("  " + text), text) is False


def test_substantive_claim_is_accepted():
    segment = (
        "Recent measurements from the IPCC show that carbon emissions have increased "
        "dramatically over the past fifty years."
    )
    argument = make_argument("Carbon emissions have increased dramatically since industrialisation")
    assert is_valid_argument(argument, segment) is True


def test_a_thin_reasoning_trace_no_longer_destroys_the_warrant():
    argument = make_argument(warrant_trace="Short reasoning here only")
    assert apply_semantic_corrections(argument).warrant is not None


def test_strong_qualifier_is_downgraded_when_the_claim_hedges():
    argument = make_argument(
        claim_text="Carbon emissions may suggest a warming trend in the atmosphere",
        qualifier_strength=QualifierStrength.STRONG,
    )
    qualifier = apply_semantic_corrections(argument).qualifier
    assert qualifier is not None
    assert qualifier.strength == QualifierStrength.MODERATE


def test_strong_qualifier_survives_an_unhedged_claim():
    argument = make_argument(
        claim_text="Carbon emissions cause global temperature increases unambiguously",
        qualifier_strength=QualifierStrength.STRONG,
    )
    qualifier = apply_semantic_corrections(argument).qualifier
    assert qualifier is not None
    assert qualifier.strength == QualifierStrength.STRONG


def test_claim_key_is_stable_under_case_and_whitespace():
    assert claim_key("Emissions  are Rising") == claim_key("emissions are rising")


def test_claim_key_separates_different_claims():
    assert claim_key("Emissions are rising") != claim_key("Emissions are falling")


def test_word_overlap_identical_strings():
    assert word_overlap("climate change causes warming", "climate change causes warming") == (
        pytest.approx(1.0)
    )


def test_word_overlap_completely_different_strings():
    assert word_overlap("apple orange banana", "dog cat fish") == pytest.approx(0.0)


def test_word_overlap_partial_overlap():
    assert 0.0 < word_overlap("climate change is real", "climate change is disputed") < 1.0


def test_word_overlap_empty_strings():
    assert word_overlap("", "") == pytest.approx(0.0)


def test_word_overlap_is_case_insensitive():
    assert word_overlap("Climate Change", "climate change") == pytest.approx(1.0)


def test_backing_source_external_when_reference_present():
    backing = BackingOutput(
        text="Prior study", quote="Smith 2019", source_ref="Smith et al. 2019", source_year=2019
    )
    assert backing_source(backing, 2022) == RelationSource.EXTERNAL


def test_backing_source_external_when_older_than_document():
    backing = BackingOutput(text="Earlier finding", quote="q", source_ref=None, source_year=2015)
    assert backing_source(backing, 2022) == RelationSource.EXTERNAL


def test_backing_source_same_doc_without_reference():
    backing = BackingOutput(text="As stated above", quote="q", source_ref=None, source_year=None)
    assert backing_source(backing, 2022) == RelationSource.SAME_DOC


def test_backing_source_same_doc_when_year_matches_document():
    backing = BackingOutput(text="Table 3", quote="q", source_ref=None, source_year=2022)
    assert backing_source(backing, 2022) == RelationSource.SAME_DOC
