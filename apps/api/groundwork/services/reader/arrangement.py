import re
from collections.abc import Sequence

from groundwork_shared.blocks import ParsedBlock
from groundwork_shared.enums import BlockKind

_FLOATS = {BlockKind.TABLE, BlockKind.PICTURE, BlockKind.CAPTION, BlockKind.FOOTNOTE}
_RUNS = {BlockKind.LIST_ITEM, BlockKind.FOOTNOTE}
_COLUMN_RATIO = 0.6
_SIDE_LABEL_WORDS = 3
_SIDE_LABEL_DRIFT = 4
_LABELLED_TEXT_LENGTH = 100
_SENTENCE_END = re.compile(r"[.!?:;]$|(?<!\d)[.!?:;][\s\d,\"'”’)\]*†–-]*$")
_TABLE_NOTE = re.compile(r"^(?:(?:Abbreviations?|Notes?|Sources?)\b[:.]|[a-z*†‡] ?[A-Z])")
_PARAGRAPH_NUMBER = re.compile(r"^(?:\d+\.|\(\d+\))\s*$")
_LEADING_RULE = re.compile(r"^[-_=\s]+")


def arrange(blocks: Sequence[ParsedBlock]) -> list[list[ParsedBlock]]:
    return _group(_without_repeated_captions(_with_table_notes(blocks)))


def place_side_labels(blocks: Sequence[ParsedBlock]) -> list[ParsedBlock]:
    labels: dict[int, ParsedBlock] = {}
    for block in blocks:
        labelled = _labelled_block(block, blocks) if _may_be_label(block) else None
        if labelled:
            labels[labelled.ordinal] = block.model_copy(update={"kind": BlockKind.SECTION_HEADER})
    moved = {label.ordinal for label in labels.values()}
    placed: list[ParsedBlock] = []
    for block in blocks:
        if block.ordinal in labels:
            placed.append(labels[block.ordinal])
        if block.ordinal not in moved:
            placed.append(block)
    return placed


def _may_be_label(block: ParsedBlock) -> bool:
    return (
        block.kind is BlockKind.TEXT
        and block.text.isupper()
        and len(block.text.split()) <= _SIDE_LABEL_WORDS
    )


def _labelled_block(label: ParsedBlock, blocks: Sequence[ParsedBlock]) -> ParsedBlock | None:
    if label.bbox is None:
        return None
    for block in blocks:
        if block.kind is not BlockKind.TEXT or block.page_no != label.page_no or not block.bbox:
            continue
        is_beside = (
            abs(block.bbox.top - label.bbox.top) < _SIDE_LABEL_DRIFT
            and block.bbox.left > label.bbox.right
        )
        if is_beside and len(block.text) >= _LABELLED_TEXT_LENGTH:
            return block
    return None


def _group(blocks: Sequence[ParsedBlock]) -> list[list[ParsedBlock]]:
    groups: list[list[ParsedBlock]] = []
    index = 0
    while index < len(blocks):
        block = blocks[index]
        index += 1
        if block.kind is BlockKind.TEXT:
            paragraph, floats, index = _paragraph(blocks, index)
            groups.append(paragraph)
            groups.extend(_group(floats))
        elif block.kind in _RUNS and groups and groups[-1][0].kind is block.kind:
            groups[-1].append(block)
        else:
            groups.append([block])
    return groups


def _paragraph(
    blocks: Sequence[ParsedBlock], index: int
) -> tuple[list[ParsedBlock], list[ParsedBlock], int]:
    paragraph = [blocks[index - 1]]
    floats: list[ParsedBlock] = []
    while _is_open(paragraph[-1]):
        resume = index
        while resume < len(blocks) and blocks[resume].kind in _FLOATS:
            resume += 1
        if resume == len(blocks) or not _belongs_together(paragraph[-1], blocks[resume]):
            break
        floats.extend(blocks[index:resume])
        paragraph.append(blocks[resume])
        index = resume + 1
    return paragraph, floats, index


def _is_open(block: ParsedBlock) -> bool:
    return _is_number(block) or _SENTENCE_END.search(block.text.rstrip()) is None


def _belongs_together(previous: ParsedBlock, block: ParsedBlock) -> bool:
    if block.kind is not BlockKind.TEXT:
        return False
    if _is_number(previous):
        return not _is_number(block)
    return _is_column_wide(previous, block) and _continues_sentence(block)


def _continues_sentence(block: ParsedBlock) -> bool:
    return _LEADING_RULE.sub("", block.text)[:1].islower()


def _is_column_wide(block: ParsedBlock, continuation: ParsedBlock) -> bool:
    if block.bbox is None or continuation.bbox is None:
        return True
    return block.bbox.width >= _COLUMN_RATIO * continuation.bbox.width


def _is_number(block: ParsedBlock) -> bool:
    return _PARAGRAPH_NUMBER.match(block.text) is not None


def _with_table_notes(blocks: Sequence[ParsedBlock]) -> list[ParsedBlock]:
    result: list[ParsedBlock] = []
    below_table = False
    for block in blocks:
        is_text_note = block.kind is BlockKind.TEXT and _TABLE_NOTE.match(block.text) is not None
        if below_table and is_text_note:
            block = block.model_copy(update={"kind": BlockKind.FOOTNOTE})
        below_table = block.kind is BlockKind.TABLE or (
            below_table and block.kind is BlockKind.FOOTNOTE
        )
        result.append(block)
    return result


def _without_repeated_captions(blocks: Sequence[ParsedBlock]) -> list[ParsedBlock]:
    captions = {block.table.caption for block in blocks if block.table}
    return [
        block
        for block in blocks
        if block.kind is not BlockKind.SECTION_HEADER or block.text not in captions
    ]
