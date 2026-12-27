import re
from collections.abc import Mapping, Sequence
from functools import reduce
from operator import add

from groundwork_shared.blocks import ParsedBlock
from groundwork_shared.enums import BlockKind
from groundwork_shared.figures import Figure, find_figures

from groundwork.domain.reader import (
    FigureElement,
    FootnotesElement,
    HeadingElement,
    ListElement,
    MarkedText,
    ParagraphElement,
    PreformattedElement,
    ReaderElement,
)
from groundwork.services.reader.arrangement import arrange, place_side_labels
from groundwork.services.reader.furniture import without_furniture
from groundwork.services.reader.headings import heading_levels
from groundwork.services.reader.source_text import (
    Letters,
    Quote,
    SourceText,
    clean,
    join_marked,
    letters_of,
)
from groundwork.services.reader.tables import build_table

_OWN_MARKER = re.compile(r"^(?:[A-Z\d]+(?:\.\d+)*[.):]|\([a-zA-Z\d]+\)|[a-z][.)]|[•*–-])\s")
_BIBLIOGRAPHY = re.compile(r"^(?:references|bibliography|works cited)\b", re.IGNORECASE)


def compose(
    blocks: Sequence[ParsedBlock], quotes: Sequence[Quote], pages: Sequence[str] = ()
) -> list[ReaderElement]:
    figures = {figure.anchor.ordinal: figure for figure in find_figures(blocks)}
    parts = {ordinal for figure in figures.values() for ordinal in figure.ordinals}
    readable = place_side_labels(
        [
            block
            for block in without_furniture(blocks, quotes)
            if block.ordinal in figures or block.ordinal not in parts
        ]
    )
    composer = _Composer(readable, figures, quotes, pages)
    elements: list[ReaderElement] = []
    section = ""
    for group in arrange(readable):
        if group[0].kind is BlockKind.SECTION_HEADER:
            section = group[0].text
        elements.append(composer.element(group, section))
    return elements


class _Composer:
    def __init__(
        self,
        blocks: Sequence[ParsedBlock],
        figures: Mapping[int, Figure],
        quotes: Sequence[Quote],
        pages: Sequence[str],
    ) -> None:
        self._figures = figures
        self._quotes = quotes
        self._levels = heading_levels(blocks)
        self._printed = [
            letters_of("\n".join(pages[index : index + 2])) for index in range(len(pages))
        ]
        self._separate_notes = {b.text for b in blocks if b.kind is BlockKind.FOOTNOTE}

    def element(self, group: Sequence[ParsedBlock], section: str) -> ReaderElement:
        first = group[0]
        start, page = first.char_start, first.page_no
        match first.kind:
            case BlockKind.TITLE | BlockKind.SECTION_HEADER:
                level = self._levels[first.ordinal]
                return HeadingElement(
                    start=start, page=page, level=level, content=self._marked(first)
                )
            case BlockKind.LIST_ITEM:
                has_markers = any(_OWN_MARKER.match(block.text) for block in group)
                bulleted = not has_markers and not _BIBLIOGRAPHY.match(section)
                items = [self._marked(block) for block in group]
                return ListElement(start=start, page=page, bulleted=bulleted, items=items)
            case BlockKind.FOOTNOTE:
                items = [self._marked(block) for block in group]
                return FootnotesElement(start=start, page=page, items=items)
            case BlockKind.PICTURE | BlockKind.CAPTION if first.ordinal in self._figures:
                return self._figure(self._figures[first.ordinal])
            case BlockKind.CODE | BlockKind.FORMULA:
                verbatim = SourceText.verbatim(first.text, start)
                return PreformattedElement(
                    start=start, page=page, content=verbatim.marked(self._quotes)
                )
            case BlockKind.TABLE if first.table:
                notes = [n for n in first.table.footnotes if n not in self._separate_notes]
                return build_table(
                    first, first.table, notes, self._quotes, self._printed_near(first)
                )
            case _:
                paragraph = reduce(add, [self._source(block) for block in group])
                return ParagraphElement(
                    start=start, page=page, content=paragraph.marked(self._quotes)
                )

    def _figure(self, figure: Figure) -> FigureElement:
        region = figure.region if self._printed else None
        readings = [q for q in self._quotes if q.reads_figure and _touches(q, figure.captions)]
        quotes = [q for q in self._quotes if q not in readings]
        return FigureElement(
            start=figure.anchor.char_start,
            page=figure.anchor.page_no,
            ordinal=figure.anchor.ordinal,
            aspect_ratio=region.width / region.height if region else None,
            component_ids=[quote.component_id for quote in readings],
            caption=join_marked(
                [self._source(caption).marked(quotes) for caption in figure.captions]
            ),
        )

    def _marked(self, block: ParsedBlock) -> MarkedText:
        return self._source(block).marked(self._quotes)

    def _source(self, block: ParsedBlock) -> SourceText:
        return clean(block.text, block.char_start, self._printed_near(block))

    def _printed_near(self, block: ParsedBlock) -> Letters | None:
        if block.page_no is None or block.page_no > len(self._printed):
            return None
        return self._printed[block.page_no - 1]


def _touches(quote: Quote, blocks: Sequence[ParsedBlock]) -> bool:
    return any(quote.start < block.char_end and quote.end > block.char_start for block in blocks)
