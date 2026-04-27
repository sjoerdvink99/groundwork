from groundwork_shared.enums import BlockKind
from groundwork_worker.docling_parse import (
    MAX_TABLE_ROWS,
    _adjacent_footnotes,
    _find_caption,
    _Item,
    _note_apparatus,
    _table_markdown_lines,
    parse_bytes,
)

MARKDOWN = b"""# Supply Concentration

## Findings

Refined output remained concentrated overseas through 2024, with the leading
producer accounting for the majority of global supply.

| Country | Share |
|---------|-------|
| China   | 61%   |
| USA     | 4%    |

Domestic capacity expanded only marginally over the same period.
"""


def item(kind: BlockKind, text: str, page_no: int | None = 1) -> _Item:
    return _Item(kind=kind, text=text, section_path=[], page_no=page_no, bbox=None, self_ref="")


def test_markdown_document_parses_into_ordered_blocks():
    parsed = parse_bytes("note.md", MARKDOWN)

    assert parsed.blocks
    assert [block.ordinal for block in parsed.blocks] == list(range(len(parsed.blocks)))
    assert any(block.kind is BlockKind.TABLE for block in parsed.blocks)


def test_block_offsets_index_the_assembled_text_exactly():
    parsed = parse_bytes("note.md", MARKDOWN)

    for block in parsed.blocks:
        assert parsed.text[block.char_start : block.char_end] == block.text


def test_section_path_tracks_heading_nesting():
    parsed = parse_bytes("note.md", MARKDOWN)

    prose = [block for block in parsed.blocks if block.kind is BlockKind.TEXT]
    assert prose
    assert prose[0].section_path[-1] == "Findings"


def test_table_block_carries_structured_data():
    parsed = parse_bytes("note.md", MARKDOWN)

    table = next(block for block in parsed.blocks if block.kind is BlockKind.TABLE)
    assert table.table is not None
    assert table.table.num_cols == 2
    assert "China" in table.table.markdown


def test_plain_text_is_accepted_through_the_markdown_backend():
    parsed = parse_bytes("note.txt", b"A standalone paragraph of prose.\n")

    assert parsed.text.strip() == "A standalone paragraph of prose."


def test_long_tables_are_truncated_in_the_middle():
    rows = [f"| r{index} | {index} |" for index in range(MAX_TABLE_ROWS + 20)]
    lines = ["| a | b |", "|---|---|", *rows]
    kept, truncated = _table_markdown_lines(lines)

    assert truncated
    assert len(kept) < len(lines)
    assert kept[0] == "| a | b |"
    assert kept[-1] == rows[-1]
    assert any("further rows omitted" in line for line in kept)


def test_short_tables_are_not_truncated():
    lines = ["| a | b |", "|---|---|", "| 1 | 2 |"]
    kept, truncated = _table_markdown_lines(lines)

    assert not truncated
    assert kept == lines


def test_caption_is_taken_from_an_adjacent_caption_block():
    items = [item(BlockKind.CAPTION, "Table 1: Shares"), item(BlockKind.TABLE, "| a |")]
    caption, index = _find_caption(items, 1, set())

    assert caption == "Table 1: Shares"
    assert index == 0


def test_a_table_prefixed_heading_serves_as_a_caption_without_being_consumed():
    items = [item(BlockKind.SECTION_HEADER, "Table 2. Totals"), item(BlockKind.TABLE, "| a |")]
    caption, index = _find_caption(items, 1, set())

    assert caption == "Table 2. Totals"
    assert index is None


def test_an_ordinary_heading_is_not_a_caption():
    items = [item(BlockKind.SECTION_HEADER, "Findings"), item(BlockKind.TABLE, "| a |")]
    caption, index = _find_caption(items, 1, set())

    assert caption == ""
    assert index is None


def test_footnotes_following_a_table_are_consumed():
    items = [
        item(BlockKind.TABLE, "| a |"),
        item(BlockKind.FOOTNOTE, "e Estimated."),
        item(BlockKind.FOOTNOTE, "1 Excludes monazite."),
        item(BlockKind.TEXT, "Unrelated prose."),
    ]
    notes, indices = _adjacent_footnotes(items, 0)

    assert notes == ["e Estimated.", "1 Excludes monazite."]
    assert indices == [1, 2]


def test_the_note_apparatus_is_document_wide_and_bounded():
    items = [item(BlockKind.TABLE, "| a |")] + [
        item(BlockKind.FOOTNOTE, f"{index} note") for index in range(40)
    ]
    notes = _note_apparatus(items)

    assert notes
    assert len(notes) <= 20
