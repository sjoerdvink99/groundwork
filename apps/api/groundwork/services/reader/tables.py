import re
from collections.abc import Sequence
from dataclasses import dataclass

from groundwork_shared.blocks import ParsedBlock, TableData

from groundwork.domain.reader import MarkedText, TableCell, TableElement, TableRow
from groundwork.services.reader.source_text import Letters, Quote, SourceText, clean

_CELL = re.compile(r"[^|]+")
_SEPARATOR = re.compile(r"^\|[\s:|-]+\|?$")


@dataclass(frozen=True)
class _Cell:
    source: SourceText
    columns: int


def build_table(
    block: ParsedBlock,
    table: TableData,
    notes: Sequence[str],
    quotes: Sequence[Quote],
    printed: Letters | None,
) -> TableElement:
    grid_start = block.char_start + (len(table.caption) + 1 if table.caption else 0)
    grid_end = grid_start + len(table.markdown)
    whole = [q for q in quotes if _concerns_whole_table(q, block, grid_start, grid_end)]
    partial = [q for q in quotes if q not in whole]

    lines = _parse(table.markdown, grid_start, printed)
    header_count = _header_count(lines)
    return TableElement(
        start=block.char_start,
        page=block.page_no,
        caption=(
            clean(table.caption, block.char_start, printed).marked(partial)
            if table.caption
            else None
        ),
        header=[_header_row(cells, partial) for cells in lines[:header_count]],
        rows=[_body_row(cells, table.num_cols, partial) for cells in lines[header_count:]],
        notes=[MarkedText(text=clean(note, 0, printed).text) for note in notes],
        component_ids=[quote.component_id for quote in whole],
    )


def _concerns_whole_table(quote: Quote, block: ParsedBlock, start: int, end: int) -> bool:
    if quote.start >= block.char_end or quote.end <= block.char_start:
        return False
    return quote.start >= end or (quote.start <= start and quote.end >= end)


def _parse(markdown: str, offset: int, printed: Letters | None) -> list[list[SourceText]]:
    lines: list[list[SourceText]] = []
    cursor = offset
    for line in markdown.split("\n"):
        if line.startswith("|") and not _SEPARATOR.match(line):
            lines.append(
                [
                    clean(cell.group(), cursor + cell.start(), printed)
                    for cell in _CELL.finditer(line.rstrip())
                ]
            )
        cursor += len(line) + 1
    return lines


def _header_count(lines: Sequence[Sequence[SourceText]]) -> int:
    if len(lines) < 2:
        return 0
    spans_columns = len(_joined(lines[0])) < len(lines[0])
    return 2 if spans_columns and len(lines) > 2 else 1


def _joined(cells: Sequence[SourceText]) -> list[_Cell]:
    joined: list[_Cell] = []
    for cell in cells:
        if joined and cell.text and joined[-1].source.text == cell.text:
            joined[-1] = _Cell(joined[-1].source, joined[-1].columns + 1)
        else:
            joined.append(_Cell(cell, 1))
    return joined


def _header_row(cells: Sequence[SourceText], quotes: Sequence[Quote]) -> TableRow:
    return TableRow(cells=[_table_cell(cell, quotes) for cell in _joined(cells)])


def _body_row(cells: Sequence[SourceText], columns: int, quotes: Sequence[Quote]) -> TableRow:
    joined = _joined(cells)
    is_label = len(cells) > 1 and bool(cells[0].text) and not any(c.text for c in cells[1:])
    if is_label or len(joined) == 1:
        label = _Cell(cells[0], columns)
        return TableRow(cells=[_table_cell(label, quotes)], is_group=columns > 1)
    return TableRow(cells=[_table_cell(_Cell(cell, 1), quotes) for cell in cells])


def _table_cell(cell: _Cell, quotes: Sequence[Quote]) -> TableCell:
    return TableCell(content=cell.source.marked(quotes), columns=cell.columns)
