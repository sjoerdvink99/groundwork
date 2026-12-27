import re
from collections.abc import Sequence
from math import sqrt

from groundwork_shared.blocks import ParsedBlock
from groundwork_shared.enums import BlockKind

TITLE_LEVEL = 1
_SECTION_LEVEL = 2
_DEEPEST_LEVEL = 5

_CHARACTER_ASPECT = 0.5
_TITLE_RATIO = 1.15
_SECTION_RATIO = 0.95
_SUBSECTION_RATIO = 0.75

_DIVISION = re.compile(r"^(chapter|section|part|appendix|attachment)\s+[\dIVX]+", re.IGNORECASE)
_DECIMAL = re.compile(r"^[A-Z\d]+((?:\.\d+)+)\.?\s")
_OUTLINE_STYLES = {
    "roman": re.compile(r"^[IVX]+\.\s"),
    "capital": re.compile(r"^[A-Z]\.\s"),
    "number": re.compile(r"^\d+\.?\s"),
    "letter": re.compile(r"^\(?[a-z]\)\s"),
    "parenthesis": re.compile(r"^\((?:\d+|[ivx]+)\)\s"),
}


def heading_levels(blocks: Sequence[ParsedBlock]) -> dict[int, int]:
    headings = [b for b in blocks if b.kind in (BlockKind.TITLE, BlockKind.SECTION_HEADER)]
    title = _title(headings)
    sections = [heading for heading in headings if heading is not title]
    levels = _nested_levels(sections) or _inferred_levels(sections)
    if title:
        levels[title.ordinal] = TITLE_LEVEL
    return levels


def _title(headings: Sequence[ParsedBlock]) -> ParsedBlock | None:
    explicit = next((h for h in headings if h.kind is BlockKind.TITLE), None)
    if explicit:
        return explicit
    first_page = [h for h in headings if h.page_no == 1]
    if not first_page:
        return None
    largest = max(first_page, key=_type_size)
    others = [_type_size(h) for h in headings if h.page_no != 1]
    if others and _type_size(largest) < _TITLE_RATIO * _common_largest(others):
        return None
    return largest


def _nested_levels(sections: Sequence[ParsedBlock]) -> dict[int, int]:
    depths = {section.ordinal: len(section.section_path) for section in sections}
    if len(set(depths.values())) < 2:
        return {}
    shallowest = min(depths.values())
    return {ordinal: _bounded(depth - shallowest) for ordinal, depth in depths.items()}


def _inferred_levels(sections: Sequence[ParsedBlock]) -> dict[int, int]:
    if not sections:
        return {}
    styles = _outline_styles(sections)
    present = [style for style in _OUTLINE_STYLES if style in styles.values()]
    reference = _common_largest([_type_size(section) for section in sections])
    levels: dict[int, int] = {}
    for section in sections:
        decimal = _DECIMAL.match(section.text)
        if _DIVISION.match(section.text):
            depth = 0
        elif decimal:
            depth = decimal.group(1).count(".")
        elif section.ordinal in styles:
            depth = present.index(styles[section.ordinal])
        else:
            depth = _depth_by_size(_type_size(section) / reference)
        levels[section.ordinal] = _bounded(depth)
    return levels


def _outline_styles(sections: Sequence[ParsedBlock]) -> dict[int, str]:
    styles: dict[int, str] = {}
    last_capital = ""
    for section in sections:
        style = next(
            (name for name, pattern in _OUTLINE_STYLES.items() if pattern.match(section.text)),
            None,
        )
        if style is None:
            continue
        initial = section.text[0]
        if style == "roman" and section.text[1] == "." and _follows(last_capital, initial):
            style = "capital"
        if style == "capital":
            last_capital = initial
        elif style == "roman":
            last_capital = ""
        styles[section.ordinal] = style
    return styles


def _follows(previous: str, letter: str) -> bool:
    return bool(previous) and ord(letter) == ord(previous) + 1


def _type_size(block: ParsedBlock) -> float:
    if block.bbox is None:
        return 1.0
    height = max(block.bbox.height, 1.0)
    width = max(block.bbox.width, 1.0)
    lines = max(1, round(sqrt(len(block.text) * _CHARACTER_ASPECT * height / width)))
    return height / lines


def _common_largest(sizes: Sequence[float]) -> float:
    ordered = sorted(sizes, reverse=True)
    for larger, smaller in zip(ordered, ordered[1:], strict=False):
        if smaller >= _SECTION_RATIO * larger:
            return larger
    return ordered[0]


def _depth_by_size(ratio: float) -> int:
    if ratio >= _SECTION_RATIO:
        return 0
    return 1 if ratio >= _SUBSECTION_RATIO else 2


def _bounded(depth: int) -> int:
    return min(_SECTION_LEVEL + depth, _DEEPEST_LEVEL)
