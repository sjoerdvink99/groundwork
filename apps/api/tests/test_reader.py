import uuid
from dataclasses import replace

import pytest
from groundwork.domain.reader import (
    FigureElement,
    FootnotesElement,
    HeadingElement,
    ListElement,
    MarkedText,
    ParagraphElement,
    ReaderElement,
    TableElement,
)
from groundwork.services.reader.composition import compose
from groundwork.services.reader.source_text import Quote, clean, join_marked, letters_of
from groundwork_shared.blocks import BoundingBox, ParsedBlock, TableData, assemble_text
from groundwork_shared.enums import BlockKind

COLUMN = BoundingBox(left=40, top=600, right=290, bottom=500)


def block(kind: BlockKind, text: str, **fields) -> ParsedBlock:
    defaults = {"ordinal": 0, "char_start": 0, "char_end": 0, "page_no": 1, "bbox": COLUMN}
    return ParsedBlock(kind=kind, text=text, **{**defaults, **fields})


def text(value: str, **fields) -> ParsedBlock:
    return block(BlockKind.TEXT, value, **fields)


def heading(value: str, size: float = 10, **fields) -> ParsedBlock:
    box = BoundingBox(left=40, top=600, right=40 + len(value) * size / 2, bottom=600 - size)
    return block(BlockKind.SECTION_HEADER, value, **{"bbox": box, **fields})


def table(markdown: str, caption: str = "", **fields) -> ParsedBlock:
    columns = markdown.split("\n")[0].count("|") - 1
    data = TableData(markdown=markdown, num_rows=2, num_cols=columns, caption=caption, **fields)
    return block(BlockKind.TABLE, f"{caption}\n{markdown}" if caption else markdown, table=data)


def document(*blocks: ParsedBlock) -> list[ParsedBlock]:
    _, spans = assemble_text([b.text for b in blocks])
    return [
        b.model_copy(update={"ordinal": ordinal, "char_start": start, "char_end": end})
        for ordinal, (b, (start, end)) in enumerate(zip(blocks, spans, strict=True))
    ]


def quote(blocks: list[ParsedBlock], words: str) -> Quote:
    full, _ = assemble_text([b.text for b in blocks])
    start = full.index(words)
    return Quote(uuid.uuid4(), start, start + len(words))


def marked_words(content: MarkedText) -> list[str]:
    return [content.text[mark.start : mark.end] for mark in content.marks]


def kinds(elements: list[ReaderElement]) -> list[str]:
    return [element.kind for element in elements]


@pytest.mark.parametrize(
    ("raw", "printed", "expected"),
    [
        ("no clinical bene fi t was seen", "no clinical benefit was seen", None),
        ("to fi ght the cancer cells", "to fight the cancer cells", None),
        ("the medianfollow-upwas11.6 months", "the median follow-up was 11.6 months", None),
        ("it was con fi rmed twice", "it was con\ufb01rmed\r\ntwice", "it was confirmed twice"),
        ("molecules from enzymes", "moleculesfrom enzymes", "molecules from enzymes"),
        ("nothing like the page", "a different sentence", "nothing like the page"),
    ],
)
def test_spacing_follows_the_printed_page(raw: str, printed: str, expected: str | None):
    assert clean(raw, 0, letters_of(printed)).text == (expected or printed)


def test_a_quote_marks_the_same_words_after_the_text_is_repaired():
    raw = "We saw no bene fi t inpatients at all."
    source = clean(raw, 100, letters_of("We saw no benefit in patients at all."))
    quoted = "no bene fi t inpatients"
    start = 100 + raw.index(quoted)

    content = source.marked([Quote(uuid.uuid4(), start, start + len(quoted))])

    assert marked_words(content) == ["no benefit in patients"]


def test_drawn_rules_are_not_text():
    assert clean("------------------ function exception", 0).text == "function exception"


def test_a_paragraph_split_by_a_float_is_joined_and_keeps_its_marks():
    blocks = document(
        text("Adverse events of any"),
        block(BlockKind.FOOTNOTE, "a Not included."),
        text("cause occurred often."),
    )
    marks = [quote(blocks, "of any"), quote(blocks, "cause occurred")]

    paragraph, footnotes = compose(blocks, marks)

    assert isinstance(paragraph, ParagraphElement)
    assert isinstance(footnotes, FootnotesElement)
    assert paragraph.content.text == "Adverse events of any cause occurred often."
    assert marked_words(paragraph.content) == ["of any", "cause occurred"]


@pytest.mark.parametrize("ending", ["done.", "done. 10", "done.*", "done:"])
def test_a_finished_sentence_is_not_joined(ending: str):
    blocks = document(text(f"The work is {ending}"), text("iPhones are next."))
    assert kinds(compose(blocks, [])) == ["paragraph", "paragraph"]


def test_a_narrow_sidebar_is_not_joined_to_the_next_column():
    sidebar = BoundingBox(left=440, top=228, right=540, bottom=204)
    blocks = document(text("Attribution License", bbox=sidebar), text("therapy has shown effect."))
    assert kinds(compose(blocks, [])) == ["paragraph", "paragraph"]


def test_a_paragraph_number_joins_its_paragraph():
    elements = compose(document(text("20."), text("The Court finds this."), text("21.")), [])
    assert [e.content.text for e in elements if isinstance(e, ParagraphElement)] == [
        "20. The Court finds this.",
        "21.",
    ]


def test_running_headers_and_stray_symbols_are_left_out():
    top = BoundingBox(left=40, top=780, right=290, bottom=770)
    pages = [
        page_block
        for page, body in enumerate(("First.", "Second.", "Third."), start=1)
        for page_block in (
            text(f"Case 22 Page: {page}", page_no=page, bbox=top),
            text("5", page_no=page),
            text(body, page_no=page),
        )
    ]
    elements = compose(document(*pages), [])
    assert [e.content.text for e in elements if isinstance(e, ParagraphElement)] == [
        "First.",
        "Second.",
        "Third.",
    ]


def test_quoted_text_is_never_left_out():
    blocks = document(text("57%"), text("Body."))
    first = compose(blocks, [quote(blocks, "57%")])[0]
    assert isinstance(first, ParagraphElement)
    assert marked_words(first.content) == ["57%"]


def test_a_side_label_becomes_the_heading_of_its_text():
    label = BoundingBox(left=20, top=600, right=35, bottom=592)
    blocks = document(
        text("PURPOSE", bbox=label),
        text("METHODS", bbox=label.model_copy(update={"top": 450})),
        text("Why. " * 30),
        text("How. " * 30, bbox=COLUMN.model_copy(update={"top": 450})),
    )
    assert kinds(compose(blocks, [])) == ["heading", "paragraph", "heading", "paragraph"]


def levels(*headings: ParsedBlock) -> list[int]:
    elements = compose(document(text("Cover page."), *headings), [])
    return [e.level for e in elements if isinstance(e, HeadingElement)]


def section(value: str, size: float = 10, **fields) -> ParsedBlock:
    return heading(value, size, page_no=2, **fields)


def test_heading_levels_follow_type_size():
    assert levels(
        heading("The Title", 24),
        section("METHODS", 10),
        section("Patients", 8.8),
        section("RESULTS", 10),
    ) == [1, 2, 3, 2]


def test_heading_levels_follow_an_outline():
    assert levels(
        section("I. Facts"),
        section("H. Threats"),
        section("I. Confession"),
        section("1. Interview"),
        section("II. Law"),
    ) == [2, 3, 3, 4, 2]


def test_heading_levels_follow_the_nesting_of_the_source():
    assert levels(
        section("Guide", section_path=["Guide"]),
        section("Setup", section_path=["Guide", "Setup"]),
        section("Keys", section_path=["Guide", "Setup", "Keys"]),
    ) == [2, 3, 4]


def test_references_and_numbered_items_have_no_bullets():
    blocks = document(
        block(BlockKind.LIST_ITEM, "apples"),
        heading("REFERENCES"),
        block(BlockKind.LIST_ITEM, "Diab A, 2023"),
        heading("Duties"),
        block(BlockKind.LIST_ITEM, "1.1. The commander decides."),
    )
    lists = [e for e in compose(blocks, []) if isinstance(e, ListElement)]
    assert [e.bulleted for e in lists] == [True, False, False]


TRIAL = """| | Drug | Drug |
|---|---|---|
| Event | Any | Severe |
| Sex | | |
| Male | 58.6 | 58.6 |"""


def compose_table(blocks: list[ParsedBlock], quotes: list[Quote]) -> TableElement:
    element = next(e for e in compose(blocks, quotes) if isinstance(e, TableElement))
    return element


def test_a_table_keeps_its_structure():
    element = compose_table(document(table(TRIAL, "Table 1. Safety")), [])

    assert element.caption and element.caption.text == "Table 1. Safety"
    assert [[(c.content.text, c.columns) for c in row.cells] for row in element.header] == [
        [("", 1), ("Drug", 2)],
        [("Event", 1), ("Any", 1), ("Severe", 1)],
    ]
    assert [(row.is_group, [c.content.text for c in row.cells]) for row in element.rows] == [
        (True, ["Sex"]),
        (False, ["Male", "58.6", "58.6"]),
    ]


def test_a_quote_in_a_table_marks_its_cells():
    blocks = document(text("Before."), table(TRIAL, "Table 1. Safety"))
    element = compose_table(blocks, [quote(blocks, "Male | 58.6")])

    assert [marked_words(c.content) for c in element.rows[1].cells] == [["Male"], ["58.6"], []]
    assert element.component_ids == []


def test_a_quote_of_the_whole_table_belongs_to_the_table():
    blocks = document(table(TRIAL, "Table 1. Safety"))
    whole = quote(blocks, TRIAL)
    element = compose_table(blocks, [whole])

    assert element.component_ids == [whole.component_id]
    assert all(not c.content.marks for row in element.rows for c in row.cells)


def test_a_heading_that_repeats_a_table_caption_is_left_out():
    blocks = document(heading("Table 1. Safety"), table(TRIAL, "Table 1. Safety"))
    assert kinds(compose(blocks, [])) == ["table"]


def test_table_notes_are_shown_once():
    note = block(BlockKind.FOOTNOTE, "a Shown below.")
    blocks = document(table(TRIAL, footnotes=["a Shown below.", "b Kept."]), note)
    assert [n.text for n in compose_table(blocks, []).notes] == ["b Kept."]


def test_text_under_a_table_that_reads_as_a_note_is_a_footnote():
    blocks = document(table(TRIAL), text("Abbreviations: OS, survival."), text("The trial ran."))
    assert kinds(compose(blocks, [])) == ["table", "footnotes", "paragraph"]


def test_a_picture_has_proportions_only_when_its_page_can_be_read():
    blocks = document(block(BlockKind.PICTURE, "Fig. 1 Flow"))
    without_pages = compose(blocks, [])[0]
    with_pages = compose(blocks, [], ["Fig. 1 Flow"])[0]
    assert isinstance(without_pages, FigureElement) and without_pages.aspect_ratio is None
    assert isinstance(with_pages, FigureElement) and with_pages.aspect_ratio == 2.5


def box(left: float, top: float, right: float, bottom: float) -> BoundingBox:
    return BoundingBox(left=left, top=top, right=right, bottom=bottom)


def figures_in(blocks: list[ParsedBlock], *quotes: Quote) -> list[FigureElement]:
    elements = compose(blocks, quotes, ["A page"])
    return [e for e in elements if isinstance(e, FigureElement)]


def test_a_reading_of_a_figure_is_listed_under_it_and_not_marked_in_the_caption():
    caption = "Fig. 2 | Survival by group."
    blocks = document(block(BlockKind.CAPTION, caption, bbox=box(40, 190, 295, 30)))
    reading = replace(quote(blocks, caption), reads_figure=True)
    [figure] = figures_in(blocks, reading, quote(blocks, "Survival"))

    assert figure.component_ids == [reading.component_id]
    assert marked_words(figure.caption) == ["Survival"]


def test_a_caption_split_over_blocks_becomes_one_caption_in_order():
    blocks = document(
        block(BlockKind.PICTURE, "over three days.", bbox=box(100, 740, 480, 380)),
        block(BlockKind.CAPTION, "Extended Data Fig. 2 | Cells", bbox=box(40, 368, 295, 282)),
        block(BlockKind.CAPTION, "grew steadily", bbox=box(306, 368, 560, 292)),
    )
    [figure] = figures_in(blocks, quote(blocks, "three days"))

    assert figure.caption.text == "Extended Data Fig. 2 | Cells grew steadily over three days."
    assert marked_words(figure.caption) == ["three days"]
    assert figure.aspect_ratio == pytest.approx(380 / 360)


def test_a_caption_without_space_above_has_no_image():
    blocks = document(
        text("Body text.", bbox=box(40, 740, 295, 200)),
        block(BlockKind.CAPTION, "Fig. 4 | Next page.", bbox=box(40, 190, 295, 30)),
    )
    assert figures_in(blocks)[0].aspect_ratio is None


def test_two_figures_on_a_page_stay_apart():
    blocks = document(
        block(BlockKind.PICTURE, "Fig. 6 First.", bbox=box(40, 740, 560, 500)),
        block(BlockKind.PICTURE, "Fig. 7 Second.", bbox=box(40, 400, 560, 200)),
    )
    assert [f.caption.text for f in figures_in(blocks)] == ["Fig. 6 First.", "Fig. 7 Second."]


def test_unreadable_symbols_are_not_a_caption():
    blocks = document(
        block(BlockKind.PICTURE, "… ɣ ‡ ƒ", bbox=box(40, 740, 555, 320)),
        block(BlockKind.CAPTION, "Fig. 2 | Activation.", bbox=box(40, 310, 284, 294)),
    )
    assert [f.caption.text for f in figures_in(blocks)] == ["Fig. 2 | Activation."]


@pytest.mark.parametrize("value", ["Fig. 4). We confirmed this.", "s/ Joshua Salzman"])
def test_a_mislabelled_caption_is_read_as_text(value: str):
    assert kinds(compose(document(block(BlockKind.CAPTION, value)), [])) == ["paragraph"]


def test_every_character_leads_back_to_its_place_in_the_document():
    blocks = document(text("First  part\x02 of"), text("the sentence."))
    content = clean(blocks[1].text, blocks[1].char_start).marked([])
    assert [(run.at, run.offset) for run in content.source] == [(0, blocks[1].char_start)]

    raw = clean("First  part\x02 of", 100).marked([])
    assert raw.text == "First part of"
    for index, char in enumerate(raw.text):
        run = [r for r in raw.source if r.at <= index][-1]
        if char != " ":
            assert "First  part\x02 of"[run.offset + index - run.at - 100] == char


def test_a_joined_caption_keeps_the_place_of_each_part():
    joined = join_marked([clean("one", 50).marked([]), clean("two", 10).marked([])])
    assert joined.text == "one two"
    assert [(run.at, run.offset) for run in joined.source] == [(0, 50), (4, 10)]


def test_a_quote_across_a_page_header_does_not_bring_the_header_back():
    header = "Journal of Tests"
    blocks = document(
        *[
            block(kind, value, page_no=page, bbox=box(40, top, 300, top - 20))
            for page in range(1, 4)
            for kind, value, top in (
                (BlockKind.TEXT, header, 780),
                (BlockKind.TEXT, f"body text of page {page} goes on", 700),
                (BlockKind.TEXT, "last line of the page", 100),
            )
        ]
    )
    whole = Quote(uuid.uuid4(), blocks[1].char_start, blocks[7].char_end)
    assert header not in [e.content.text for e in compose(blocks, [whole]) if e.kind == "paragraph"]
