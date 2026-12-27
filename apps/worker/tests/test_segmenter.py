from groundwork_shared.blocks import ParsedBlock, assemble_text
from groundwork_shared.enums import BlockKind, SegmentKind
from groundwork_worker.nlp.segmenter import (
    MAX_SEGMENT_WORDS,
    MIN_SEGMENT_WORDS,
    is_boilerplate,
    segment_blocks,
    starts_with_discourse_marker,
)


def build(*specs: tuple[BlockKind, str, list[str]]) -> tuple[list[ParsedBlock], str]:
    text, spans = assemble_text([body for _, body, _ in specs])
    blocks = [
        ParsedBlock(
            ordinal=index,
            kind=kind,
            text=body,
            section_path=section,
            char_start=start,
            char_end=end,
        )
        for index, ((kind, body, section), (start, end)) in enumerate(
            zip(specs, spans, strict=True)
        )
    ]
    return blocks, text


def sentence(word: str, count: int) -> str:
    return " ".join([word] * count) + "."


def test_offsets_index_the_assembled_text_exactly():
    blocks, text = build(
        (BlockKind.SECTION_HEADER, "Findings", ["Findings"]),
        (BlockKind.TEXT, sentence("alpha", 60), ["Findings"]),
        (BlockKind.TEXT, sentence("beta", 60), ["Findings"]),
    )
    report = segment_blocks(blocks)

    assert report.segments
    for segment in report.segments:
        assert text[segment.char_start : segment.char_end] == segment.text


def test_discourse_marker_binds_a_paragraph_to_its_predecessor():
    blocks, _ = build(
        (BlockKind.TEXT, sentence("evidence", 300), ["Results"]),
        (BlockKind.TEXT, "Therefore " + sentence("conclusion", 40), ["Results"]),
    )
    report = segment_blocks(blocks)

    assert len(report.segments) == 1


def test_settled_paragraph_without_a_marker_starts_a_new_segment():
    blocks, _ = build(
        (BlockKind.TEXT, sentence("evidence", 300), ["Results"]),
        (BlockKind.TEXT, "Separately " + sentence("other", 40), ["Results"]),
    )
    report = segment_blocks(blocks)

    assert len(report.segments) == 2


def test_section_change_closes_a_segment():
    blocks, _ = build(
        (BlockKind.TEXT, sentence("alpha", 40), ["One"]),
        (BlockKind.TEXT, sentence("beta", 40), ["Two"]),
    )
    report = segment_blocks(blocks)

    assert len(report.segments) == 2
    assert [segment.section_path for segment in report.segments] == [["One"], ["Two"]]


def test_tables_become_their_own_atomic_segment():
    blocks, _ = build(
        (BlockKind.TEXT, sentence("alpha", 40), ["One"]),
        (BlockKind.TABLE, "| a | b |\n|---|---|\n| 1 | 2 |", ["One"]),
        (BlockKind.TEXT, sentence("beta", 40), ["One"]),
    )
    report = segment_blocks(blocks)

    assert [segment.kind for segment in report.segments] == [
        SegmentKind.PROSE,
        SegmentKind.TABLE,
        SegmentKind.PROSE,
    ]


def test_boilerplate_sections_are_skipped_and_counted():
    blocks, _ = build(
        (BlockKind.TEXT, sentence("alpha", 40), ["Findings"]),
        (BlockKind.TEXT, sentence("citation", 40), ["References"]),
    )
    report = segment_blocks(blocks)

    assert len(report.segments) == 1
    assert report.skipped_boilerplate == 1


def test_no_segment_exceeds_the_word_cap():
    blocks, _ = build((BlockKind.TEXT, " ".join(["word"] * 2000), ["One"]))
    report = segment_blocks(blocks)

    assert report.segments
    for segment in report.segments:
        assert len(segment.text.split()) <= MAX_SEGMENT_WORDS


def test_short_fragments_are_dropped_and_counted():
    blocks, _ = build((BlockKind.TEXT, "Too short.", ["One"]))
    report = segment_blocks(blocks)

    assert report.segments == []
    assert report.skipped_short == 1


def test_minimum_is_below_the_cap():
    assert MIN_SEGMENT_WORDS < MAX_SEGMENT_WORDS


def test_boilerplate_matcher_accepts_real_headings():
    assert is_boilerplate(["References"])
    assert is_boilerplate(["Bibliography"])
    assert is_boilerplate(["Acknowledgments"])
    assert is_boilerplate(["About This Report"])
    assert not is_boilerplate(["Results"])
    assert not is_boilerplate(["Reference Architecture"])


def test_boilerplate_matcher_reads_the_whole_heading():
    assert is_boilerplate(["7. References"])
    assert is_boilerplate(["IV. Acknowledgements"])
    assert is_boilerplate(["References and Notes"])
    assert is_boilerplate(["Funding"])
    assert not is_boilerplate(["Funding Shortfalls Hinder Migration"])
    assert not is_boilerplate(["Index of Industrial Production"])
    assert not is_boilerplate(["Contents of the Agreement"])


def test_discourse_marker_detection_is_prefix_anchored():
    assert starts_with_discourse_marker("However, the data disagree.")
    assert starts_with_discourse_marker("Because coverage rose, incidence fell.")
    assert not starts_with_discourse_marker("The study however was small.")


def test_a_labelled_figure_becomes_its_own_segment_quoting_its_caption():
    blocks, text = build(
        (BlockKind.TEXT, sentence("alpha", 60), ["Results"]),
        (BlockKind.CAPTION, "Fig. 2 | Survival by treatment group.", ["Results"]),
        (BlockKind.TEXT, sentence("beta", 60), ["Results"]),
    )
    segments = segment_blocks(blocks).segments

    assert [s.kind for s in segments] == [SegmentKind.PROSE, SegmentKind.FIGURE, SegmentKind.PROSE]
    figure = segments[1]
    assert text[figure.char_start : figure.char_end] == "Fig. 2 | Survival by treatment group."


def test_a_picture_without_a_label_is_not_evidence():
    blocks, _ = build((BlockKind.PICTURE, "", ["Results"]))
    assert segment_blocks(blocks).segments == []
