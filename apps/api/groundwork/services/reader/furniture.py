import re
from collections import defaultdict
from collections.abc import Sequence

from groundwork_shared.blocks import ParsedBlock
from groundwork_shared.enums import BlockKind

from groundwork.services.reader.source_text import Quote

_REPEATED_PAGES = 3
_POSITION_DRIFT = 8
_DIGITS = re.compile(r"\d+")
_MEANINGFUL_SYMBOLS = re.compile(r"^(?:\d+\.|\(\d+\)|\*(?: ?\*)+)$")
_CONTENT_KINDS = {BlockKind.TABLE, BlockKind.PICTURE, BlockKind.FORMULA, BlockKind.CODE}


def without_furniture(blocks: Sequence[ParsedBlock], quotes: Sequence[Quote]) -> list[ParsedBlock]:
    running = _running_lines(blocks)
    return [
        block
        for block in blocks
        if block.kind in _CONTENT_KINDS
        or _is_quoted(block, quotes)
        or not (block.ordinal in running or _is_fragment(block.text))
    ]


def _is_quoted(block: ParsedBlock, quotes: Sequence[Quote]) -> bool:
    return any(
        block.char_start <= edge < block.char_end for q in quotes for edge in (q.start, q.end - 1)
    )


def _is_fragment(text: str) -> bool:
    stripped = text.strip()
    if len(stripped) < 2:
        return True
    return not (any(char.isalpha() for char in stripped) or _MEANINGFUL_SYMBOLS.match(stripped))


def _repeatable_text(block: ParsedBlock) -> str:
    if block.kind is BlockKind.SECTION_HEADER:
        return block.text
    return _DIGITS.sub("#", block.text)


def _running_lines(blocks: Sequence[ParsedBlock]) -> set[int]:
    alike: dict[tuple[str, int], list[ParsedBlock]] = defaultdict(list)
    for block in _edge_blocks(blocks):
        if block.bbox:
            position = round(block.bbox.top / _POSITION_DRIFT)
            alike[_repeatable_text(block), position].append(block)
    return {
        block.ordinal
        for group in alike.values()
        if len({block.page_no for block in group}) >= _REPEATED_PAGES
        for block in group
    }


def _edge_blocks(blocks: Sequence[ParsedBlock]) -> list[ParsedBlock]:
    pages: dict[int | None, list[tuple[float, float, ParsedBlock]]] = defaultdict(list)
    for block in blocks:
        if block.bbox:
            pages[block.page_no].append((block.bbox.top, block.bbox.bottom, block))
    edges: list[ParsedBlock] = []
    for placed in pages.values():
        highest = max(top for top, _, _ in placed)
        lowest = min(bottom for _, bottom, _ in placed)
        edges.extend(b for top, bottom, b in placed if top == highest or bottom == lowest)
    return edges
