import re
from collections.abc import Sequence
from dataclasses import dataclass, replace

from groundwork_shared.blocks import BoundingBox, ParsedBlock
from groundwork_shared.enums import BlockKind

_LABEL = re.compile(
    r"^(?:extended data |supplementary )?fig(?:ure|\.)?\s*[A-Z]?\d+(?![\d),])", re.IGNORECASE
)
_BODY_REFERENCE = re.compile(r"^fig(?:ure|\.)?\s*\d+\w*\)", re.IGNORECASE)
_WORD = re.compile(r"[^\W\d_]{3,}")
_SMALLEST_HEIGHT = 60
_SAME_LINE = 4
_RAGGED_EDGE = 12
_LINE_GAP = 12


@dataclass(frozen=True)
class Figure:
    anchor: ParsedBlock
    captions: list[ParsedBlock]
    region: BoundingBox | None

    @property
    def label(self) -> ParsedBlock | None:
        return next((c for c in self.captions[:1] if _LABEL.match(c.text)), None)

    @property
    def ordinals(self) -> set[int]:
        return {self.anchor.ordinal, *(caption.ordinal for caption in self.captions)}


def find_figures(blocks: Sequence[ParsedBlock]) -> list[Figure]:
    pages: dict[int | None, list[ParsedBlock]] = {}
    for block in blocks:
        pages.setdefault(block.page_no, []).append(block)
    page_top = max((block.bbox.top for block in blocks if block.bbox), default=0.0)
    return [figure for page in pages.values() for figure in _figures_on_page(page, page_top)]


def _figures_on_page(page: Sequence[ParsedBlock], page_top: float) -> list[Figure]:
    parts = [
        block
        for block in page
        if block.kind in (BlockKind.PICTURE, BlockKind.CAPTION)
        and not _BODY_REFERENCE.match(block.text)
        or block.kind is BlockKind.SECTION_HEADER
        and _LABEL.match(block.text)
    ]
    labelled = [part for part in parts if _LABEL.match(part.text)]
    if not labelled:
        return [
            Figure(anchor=part, captions=_readable([part]), region=part.bbox)
            for part in parts
            if part.kind is BlockKind.PICTURE
        ]

    members = {label.ordinal: [label] for label in labelled}
    for part in parts:
        if part not in labelled:
            nearest = min(labelled, key=lambda label: _distance(label, part))
            members[nearest.ordinal].append(part)
    for label in labelled:
        members[label.ordinal].extend(
            b for b in page if _continues_beside(label, b) or _continues_below(label, b)
        )
    figures = [_figure(group, page, page_top) for group in members.values()]
    return [_with_panels(figures[0], page)] if len(figures) == 1 else figures


def _figure(members: list[ParsedBlock], page: Sequence[ParsedBlock], page_top: float) -> Figure:
    label, *others = members
    captions = _readable([label, *sorted(others, key=_reading_order)])
    pictures = [b.bbox for b in members if b.kind is BlockKind.PICTURE and b.bbox]
    region = _union(pictures) if pictures else _free_space(captions, page, page_top)
    return Figure(anchor=min(members, key=lambda b: b.ordinal), captions=captions, region=region)


def _with_panels(figure: Figure, page: Sequence[ParsedBlock]) -> Figure:
    letters = [b.bbox for b in page if b.bbox and _is_panel_letter(b)]
    if figure.region is None or not letters:
        return figure
    outline = _union([figure.region, *letters])
    inside = [b.bbox for b in page if b.kind is BlockKind.TABLE and b.bbox and _is_in(b, outline)]
    return replace(figure, region=_union([outline, *inside]))


def _is_panel_letter(block: ParsedBlock) -> bool:
    return len(block.text) == 1 and block.text.isalpha()


def _is_in(block: ParsedBlock, outline: BoundingBox) -> bool:
    return (
        block.bbox is not None
        and outline.bottom <= block.bbox.bottom
        and block.bbox.top <= outline.top
        and outline.left <= block.bbox.left < outline.right
    )


def _readable(captions: Sequence[ParsedBlock]) -> list[ParsedBlock]:
    return [caption for caption in captions if _WORD.search(caption.text)]


def _continues_beside(caption: ParsedBlock, block: ParsedBlock) -> bool:
    return (
        caption.kind is BlockKind.CAPTION
        and block.kind is BlockKind.TEXT
        and caption.bbox is not None
        and block.bbox is not None
        and abs(block.bbox.top - caption.bbox.top) < _SAME_LINE
        and block.bbox.left > caption.bbox.right
        and block.text[:1].islower()
    )


def _continues_below(caption: ParsedBlock, block: ParsedBlock) -> bool:
    return (
        caption.kind is BlockKind.SECTION_HEADER
        and block.kind is BlockKind.TEXT
        and caption.bbox is not None
        and block.bbox is not None
        and abs(block.bbox.left - caption.bbox.left) < _SAME_LINE
        and 0 <= caption.bbox.bottom - block.bbox.top < _LINE_GAP
        and block.text[:1].islower()
    )


def _free_space(
    captions: Sequence[ParsedBlock], page: Sequence[ParsedBlock], page_top: float
) -> BoundingBox | None:
    boxes = [caption.bbox for caption in captions if caption.bbox]
    if not boxes:
        return None
    caption = _union(boxes)
    others = [
        block.bbox
        for block in page
        if block.bbox and block not in captions and not _is_panel_letter(block)
    ]
    page_right = max((box.right for box in others), default=caption.right)
    above = caption.model_copy(update={"bottom": caption.top})
    column_edge = max(
        (box.right for box in others if 0 <= box.right - caption.right <= _RAGGED_EDGE),
        default=caption.right,
    )
    beside = caption.model_copy(update={"left": column_edge, "right": page_right})
    for space in (above, beside):
        if space.width <= 0:
            continue
        found = space.model_copy(update={"top": _ceiling(space, others, page_top)})
        if found.height >= _SMALLEST_HEIGHT:
            return found
    return None


def _ceiling(space: BoundingBox, boxes: Sequence[BoundingBox], page_top: float) -> float:
    overlapping = [
        box
        for box in boxes
        if min(box.right, space.right) - max(box.left, space.left) > _RAGGED_EDGE
    ]
    if any(box.bottom < space.top and box.top > space.bottom for box in overlapping):
        return space.bottom
    return min((box.bottom for box in overlapping if box.bottom >= space.top), default=page_top)


def _union(boxes: Sequence[BoundingBox]) -> BoundingBox:
    return BoundingBox(
        left=min(box.left for box in boxes),
        top=max(box.top for box in boxes),
        right=max(box.right for box in boxes),
        bottom=min(box.bottom for box in boxes),
    )


def _distance(first: ParsedBlock, second: ParsedBlock) -> float:
    if first.bbox is None or second.bbox is None:
        return abs(first.ordinal - second.ordinal)
    return abs(first.bbox.bottom - second.bbox.top)


def _reading_order(block: ParsedBlock) -> tuple[bool, float, float]:
    is_picture = block.kind is BlockKind.PICTURE
    if block.bbox is None:
        return is_picture, 0, block.ordinal
    return is_picture, block.bbox.left, -block.bbox.top
