import re
from dataclasses import dataclass, field

from groundwork_shared.blocks import BLOCK_SEPARATOR, ParsedBlock
from groundwork_shared.enums import BlockKind, SegmentKind
from groundwork_shared.figures import Figure, find_figures

MIN_SEGMENT_WORDS = 25
TARGET_SEGMENT_WORDS = 260
MAX_SEGMENT_WORDS = 380
OVERLAP_SENTENCES = 1

BOILERPLATE_SECTIONS = re.compile(
    r"^\s*(?:(?:\d+(?:\.\d+)*[.):]?|[ivxlc]+[.):])\s+)?"
    r"(?:(?:references|bibliography|works cited|further reading|table of contents|contents|"
    r"abbreviations|acronyms|glossary|index|funding|disclaimer|copyright|"
    r"(?:references|abbreviations|acronyms) and [a-z]+|funding (?:sources?|statement|information)|"
    r"appendix [a-z0-9]*\s*[:.]?\s*(?:references|data|tables?)?)\s*[:.]?\s*$|"
    r"acknowledg|author contributions|conflicts? of interest|competing interests|supplementary|"
    r"about (?:this|the) (?:report|publication))",
    re.IGNORECASE,
)

DISCOURSE_MARKERS = (
    "therefore",
    "thus",
    "hence",
    "consequently",
    "as a result",
    "accordingly",
    "because",
    "since",
    "given that",
    "due to",
    "it follows that",
    "however",
    "but",
    "yet",
    "although",
    "though",
    "despite",
    "nevertheless",
    "nonetheless",
    "conversely",
    "in contrast",
    "contrary to",
    "on the other hand",
    "this suggests",
    "this implies",
    "this indicates",
    "this means",
    "this finding",
    "these findings",
    "taken together",
    "in turn",
    "for this reason",
    "that is",
    "in other words",
    "specifically",
    "in particular",
    "for example",
    "for instance",
    "moreover",
    "furthermore",
    "in addition",
)

_BODY_KINDS = frozenset({BlockKind.TEXT, BlockKind.LIST_ITEM, BlockKind.FORMULA, BlockKind.CODE})
_EVIDENCE_KINDS = {BlockKind.TABLE: SegmentKind.TABLE}

_nlp = None


@dataclass
class Segment:
    ordinal: int
    kind: SegmentKind
    text: str
    char_start: int
    char_end: int
    section_path: list[str] = field(default_factory=list)
    block_ordinals: list[int] = field(default_factory=list)


@dataclass
class SegmentationReport:
    segments: list[Segment]
    skipped_boilerplate: int
    skipped_short: int


def _get_nlp():
    global _nlp
    if _nlp is None:
        import spacy

        _nlp = spacy.blank("en")
        _nlp.add_pipe("sentencizer")
    return _nlp


def is_boilerplate(section_path: list[str]) -> bool:
    return any(BOILERPLATE_SECTIONS.match(heading) for heading in section_path)


def starts_with_discourse_marker(text: str) -> bool:
    opening = text.lstrip().lower()[:40]
    return any(opening.startswith(marker) for marker in DISCOURSE_MARKERS)


def _words(text: str) -> int:
    return len(text.split())


def segment_blocks(blocks: list[ParsedBlock]) -> SegmentationReport:
    segments: list[Segment] = []
    skipped_boilerplate = 0
    skipped_short = 0
    pending: list[ParsedBlock] = []

    def flush() -> None:
        nonlocal skipped_short
        if not pending:
            return
        for chunk in _chunk(pending):
            if _words(chunk.text) < MIN_SEGMENT_WORDS:
                skipped_short += 1
                continue
            chunk.ordinal = len(segments)
            segments.append(chunk)
        pending.clear()

    figures = [figure for figure in find_figures(blocks) if figure.label]
    figure_at = {figure.anchor.ordinal: figure for figure in figures}
    figure_parts = {ordinal for figure in figures for ordinal in figure.ordinals}

    for block in blocks:
        if figure := figure_at.get(block.ordinal):
            flush()
            segments.append(_from_figure(figure, len(segments)))
        if block.ordinal in figure_parts:
            continue

        if is_boilerplate(block.section_path):
            flush()
            skipped_boilerplate += 1
            continue

        evidence_kind = _EVIDENCE_KINDS.get(block.kind)
        if evidence_kind is not None:
            flush()
            segments.append(
                Segment(
                    ordinal=len(segments),
                    kind=evidence_kind,
                    text=block.text,
                    char_start=block.char_start,
                    char_end=block.char_end,
                    section_path=block.section_path,
                    block_ordinals=[block.ordinal],
                )
            )
            continue

        if block.kind not in _BODY_KINDS:
            flush()
            continue

        if pending and pending[-1].section_path != block.section_path:
            flush()
        if pending and pending[-1].ordinal + 1 != block.ordinal:
            flush()
        pending.append(block)

    flush()
    return SegmentationReport(
        segments=segments,
        skipped_boilerplate=skipped_boilerplate,
        skipped_short=skipped_short,
    )


def _chunk(blocks: list[ParsedBlock]) -> list[Segment]:
    segments: list[Segment] = []
    group: list[ParsedBlock] = []
    group_words = 0

    def close() -> None:
        nonlocal group, group_words
        if group:
            segments.append(_from_blocks(group))
            group = []
            group_words = 0

    for block in blocks:
        block_words = _words(block.text)
        if block_words > MAX_SEGMENT_WORDS:
            close()
            segments.extend(_split_block(block))
            continue

        if group_words + block_words > MAX_SEGMENT_WORDS:
            close()
        elif group_words >= TARGET_SEGMENT_WORDS and not starts_with_discourse_marker(block.text):
            close()

        group.append(block)
        group_words += block_words

    close()
    return segments


def _from_blocks(blocks: list[ParsedBlock]) -> Segment:
    return Segment(
        ordinal=0,
        kind=SegmentKind.PROSE,
        text=BLOCK_SEPARATOR.join(block.text for block in blocks),
        char_start=blocks[0].char_start,
        char_end=blocks[-1].char_end,
        section_path=blocks[0].section_path,
        block_ordinals=[block.ordinal for block in blocks],
    )


def _from_figure(figure: Figure, ordinal: int) -> Segment:
    label, *rest = figure.captions
    return Segment(
        ordinal=ordinal,
        kind=SegmentKind.FIGURE,
        text=label.text,
        char_start=label.char_start,
        char_end=label.char_end,
        section_path=label.section_path,
        block_ordinals=[label.ordinal, *(block.ordinal for block in rest)],
    )


def _bounded_sentences(text: str) -> list[tuple[int, int]]:
    spans: list[tuple[int, int]] = []
    for sent in _get_nlp()(text).sents:
        if not sent.text.strip():
            continue
        if _words(sent.text) <= MAX_SEGMENT_WORDS:
            spans.append((sent.start_char, sent.end_char))
            continue
        words = list(re.finditer(r"\S+", text[sent.start_char : sent.end_char]))
        for offset in range(0, len(words), MAX_SEGMENT_WORDS):
            run = words[offset : offset + MAX_SEGMENT_WORDS]
            spans.append((sent.start_char + run[0].start(), sent.start_char + run[-1].end()))
    return spans


def _carry(text: str, group: list[tuple[int, int]], incoming_words: int) -> list[tuple[int, int]]:
    carried = group[-OVERLAP_SENTENCES:]
    carried_words = sum(_words(text[start:end]) for start, end in carried)
    if carried_words + incoming_words > MAX_SEGMENT_WORDS:
        return []
    return carried


def _split_block(block: ParsedBlock) -> list[Segment]:
    sentences = _bounded_sentences(block.text)
    if not sentences:
        return []

    segments: list[Segment] = []
    group: list[tuple[int, int]] = []
    group_words = 0

    def emit() -> None:
        segments.append(
            Segment(
                ordinal=0,
                kind=SegmentKind.PROSE,
                text=block.text[group[0][0] : group[-1][1]],
                char_start=block.char_start + group[0][0],
                char_end=block.char_start + group[-1][1],
                section_path=block.section_path,
                block_ordinals=[block.ordinal],
            )
        )

    for start, end in sentences:
        sentence_words = _words(block.text[start:end])
        over_hard_limit = group_words + sentence_words > MAX_SEGMENT_WORDS
        settled = group_words >= TARGET_SEGMENT_WORDS and not starts_with_discourse_marker(
            block.text[start:end]
        )
        if group and (over_hard_limit or settled):
            emit()
            group = _carry(block.text, group, sentence_words)
            group_words = sum(_words(block.text[s:e]) for s, e in group)
        group.append((start, end))
        group_words += sentence_words

    if group:
        emit()
    return segments
