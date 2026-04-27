from groundwork_shared.enums import SegmentKind
from groundwork_worker.nlp.segmenter import Segment
from groundwork_worker.tables import (
    caption_number,
    has_deictic_reference,
    referenced_numbers,
    resolve_references,
)


def segment(ordinal: int, kind: SegmentKind, text: str) -> Segment:
    return Segment(
        ordinal=ordinal,
        kind=kind,
        text=text,
        char_start=ordinal * 100,
        char_end=ordinal * 100 + len(text),
    )


def test_caption_number_is_normalised():
    assert caption_number("Table 1: Summary of Requirements") == "table:1"
    assert caption_number("Figure 2.3 — Migration timeline") == "figure:2.3"
    assert caption_number("Salient statistics") is None


def test_referenced_numbers_finds_labelled_mentions():
    assert referenced_numbers("As shown in Table 1, supply fell.") == {"table:1"}
    assert referenced_numbers("see figure 2 and Table 3") == {"figure:2", "table:3"}
    assert referenced_numbers("no reference here") == set()


def test_deictic_reference_detection():
    assert has_deictic_reference("The table below lists the tariffs.")
    assert has_deictic_reference("as shown in the following table")
    assert not has_deictic_reference("we tabulated the results")


def test_labelled_reference_links_prose_to_its_table():
    segments = [
        segment(0, SegmentKind.PROSE, "Supply concentration rose, as shown in Table 1."),
        segment(1, SegmentKind.TABLE, "| a |"),
    ]
    links = resolve_references(segments, {1: "Table 1: Refined output by country"})

    assert links[1] == [0]


def test_deictic_reference_links_only_to_a_nearby_table():
    segments = [
        segment(0, SegmentKind.PROSE, "The table below lists tariffs."),
        segment(1, SegmentKind.TABLE, "| a |"),
        segment(9, SegmentKind.TABLE, "| b |"),
    ]
    links = resolve_references(segments, {1: "", 9: ""})

    assert links[1] == [0]
    assert links[9] == []


def test_unreferenced_table_has_no_links():
    segments = [
        segment(0, SegmentKind.PROSE, "Production was concentrated overseas."),
        segment(1, SegmentKind.TABLE, "| a |"),
    ]
    links = resolve_references(segments, {1: "Table 4: Something else"})

    assert links[1] == []


def test_a_table_referenced_twice_collects_both_passages():
    segments = [
        segment(0, SegmentKind.PROSE, "Table 2 reports the totals."),
        segment(1, SegmentKind.TABLE, "| a |"),
        segment(2, SegmentKind.PROSE, "Revisiting Table 2, the trend is clear."),
    ]
    links = resolve_references(segments, {1: "Table 2: Totals"})

    assert links[1] == [0, 2]
