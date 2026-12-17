import io
import os
import re
from dataclasses import dataclass, field
from pathlib import Path

from docling.datamodel.base_models import DocumentStream, InputFormat
from docling.datamodel.pipeline_options import PdfPipelineOptions
from docling.document_converter import DocumentConverter, PdfFormatOption
from docling_core.types.doc.document import (
    DocItem,
    DoclingDocument,
    PictureItem,
    SectionHeaderItem,
    TableItem,
    TextItem,
)
from docling_core.types.doc.labels import DocItemLabel
from groundwork_shared.blocks import (
    BoundingBox,
    ParsedBlock,
    ParsedDocument,
    TableData,
    assemble_text,
)
from groundwork_shared.enums import BlockKind

MAX_TABLE_ROWS = 40
MAX_NOTES = 20
MAX_NOTE_CHARS = 1200
_TABLE_HEAD_ROWS = 24
_TABLE_TAIL_ROWS = 8

_CAPTION_PREFIX = re.compile(
    r"^\s*(table|figure|exhibit|chart|box|appendix)\b[\s.:\d]", re.IGNORECASE
)

_LABEL_KINDS: dict[DocItemLabel, BlockKind] = {
    DocItemLabel.TITLE: BlockKind.TITLE,
    DocItemLabel.SECTION_HEADER: BlockKind.SECTION_HEADER,
    DocItemLabel.TEXT: BlockKind.TEXT,
    DocItemLabel.PARAGRAPH: BlockKind.TEXT,
    DocItemLabel.LIST_ITEM: BlockKind.LIST_ITEM,
    DocItemLabel.CAPTION: BlockKind.CAPTION,
    DocItemLabel.FOOTNOTE: BlockKind.FOOTNOTE,
    DocItemLabel.FORMULA: BlockKind.FORMULA,
    DocItemLabel.CODE: BlockKind.CODE,
    DocItemLabel.TABLE: BlockKind.TABLE,
    DocItemLabel.PICTURE: BlockKind.PICTURE,
}

_TEXT_EXTENSIONS = {".txt", ".text"}

_converter: DocumentConverter | None = None


@dataclass
class _Item:
    kind: BlockKind
    text: str
    section_path: list[str]
    page_no: int | None
    bbox: BoundingBox | None
    self_ref: str
    table: TableData | None = None
    footnotes: list[str] = field(default_factory=list)
    caption: str = ""


def get_converter() -> DocumentConverter:
    global _converter
    if _converter is None:
        options = PdfPipelineOptions()
        options.do_ocr = False
        options.do_table_structure = True
        artifacts = os.getenv("DOCLING_ARTIFACTS_PATH")
        if artifacts:
            options.artifacts_path = Path(artifacts)
        _converter = DocumentConverter(
            allowed_formats=[
                InputFormat.PDF,
                InputFormat.DOCX,
                InputFormat.MD,
                InputFormat.HTML,
                InputFormat.PPTX,
                InputFormat.XLSX,
            ],
            format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)},
        )
    return _converter


def parse_bytes(filename: str, content: bytes) -> ParsedDocument:
    stream = DocumentStream(name=_convertible_name(filename), stream=io.BytesIO(content))
    document = get_converter().convert(stream).document
    items = _attach_annotations(_walk(document))
    text, spans = assemble_text([item.text for item in items])
    blocks = [
        ParsedBlock(
            ordinal=ordinal,
            kind=item.kind,
            text=item.text,
            section_path=item.section_path,
            page_no=item.page_no,
            bbox=item.bbox,
            char_start=start,
            char_end=end,
            self_ref=item.self_ref,
            table=item.table,
        )
        for ordinal, (item, (start, end)) in enumerate(zip(items, spans, strict=True))
    ]
    return ParsedDocument(
        text=text,
        blocks=blocks,
        title=_title(items),
        page_count=document.num_pages(),
    )


def _convertible_name(filename: str) -> str:
    lower = filename.lower()
    if any(lower.endswith(extension) for extension in _TEXT_EXTENSIONS):
        return f"{filename}.md"
    return filename


def _walk(document: DoclingDocument) -> list[_Item]:
    items: list[_Item] = []
    section_stack: list[tuple[int, str]] = []

    for element, _ in document.iterate_items(with_groups=False):
        if not isinstance(element, DocItem):
            continue
        kind = _LABEL_KINDS.get(element.label)
        if kind is None:
            continue

        if isinstance(element, SectionHeaderItem):
            level = element.level or 1
            section_stack = [entry for entry in section_stack if entry[0] < level]
            section_stack.append((level, element.text.strip()))

        section_path = [name for _, name in section_stack]
        text, table = _render(element, document)
        if not text.strip():
            continue

        items.append(
            _Item(
                kind=kind,
                text=text,
                section_path=section_path,
                page_no=element.prov[0].page_no if element.prov else None,
                bbox=_bbox(element),
                self_ref=element.self_ref,
                table=table,
            )
        )
    return items


def _render(element: object, document: DoclingDocument) -> tuple[str, TableData | None]:
    if isinstance(element, TableItem):
        markdown, truncated = _table_markdown(element, document)
        data = TableData(
            markdown=markdown,
            num_rows=element.data.num_rows,
            num_cols=element.data.num_cols,
            truncated=truncated,
        )
        return markdown, data
    if isinstance(element, PictureItem):
        return element.caption_text(document).strip(), None
    if isinstance(element, TextItem):
        return element.text.strip(), None
    return "", None


def _table_markdown_lines(lines: list[str]) -> tuple[list[str], bool]:
    if len(lines) - 2 <= MAX_TABLE_ROWS:
        return lines, False
    header, separator, *rows = lines
    elided = len(rows) - _TABLE_HEAD_ROWS - _TABLE_TAIL_ROWS
    return [
        header,
        separator,
        *rows[:_TABLE_HEAD_ROWS],
        f"| … {elided} further rows omitted … |",
        *rows[-_TABLE_TAIL_ROWS:],
    ], True


def _table_markdown(table: TableItem, document: DoclingDocument) -> tuple[str, bool]:
    exported = table.export_to_markdown(document).strip().splitlines()
    lines, truncated = _table_markdown_lines([line for line in exported if line.startswith("|")])
    return "\n".join(lines), truncated


def _bbox(element: object) -> BoundingBox | None:
    prov = getattr(element, "prov", None)
    if not prov:
        return None
    box = prov[0].bbox
    return BoundingBox(left=box.l, top=box.t, right=box.r, bottom=box.b)


def _attach_annotations(items: list[_Item]) -> list[_Item]:
    consumed: set[int] = set()
    apparatus = _note_apparatus(items)

    for index, item in enumerate(items):
        if item.table is None and item.kind is not BlockKind.PICTURE:
            continue
        caption, caption_index = _find_caption(items, index, consumed)
        if caption_index is not None:
            consumed.add(caption_index)
        adjacent, adjacent_indices = _adjacent_footnotes(items, index)
        consumed.update(adjacent_indices)

        item.caption = caption
        item.footnotes = adjacent + [note for note in apparatus if note not in adjacent]
        if item.table:
            item.table.caption = caption
            item.table.footnotes = item.footnotes
            item.text = _table_text(item.table)
        elif caption:
            item.text = caption

    return [
        item
        for index, item in enumerate(items)
        if index not in consumed and (item.kind is not BlockKind.PICTURE or item.text.strip())
    ]


def _note_apparatus(items: list[_Item]) -> list[str]:
    notes: list[str] = []
    budget = MAX_NOTE_CHARS
    for item in items:
        if item.kind is not BlockKind.FOOTNOTE or len(notes) >= MAX_NOTES:
            continue
        budget -= len(item.text)
        if budget < 0:
            break
        notes.append(item.text)
    return notes


def _table_text(table: TableData) -> str:
    parts = [table.caption] if table.caption else []
    parts.append(table.markdown)
    parts.extend(table.footnotes)
    return "\n".join(parts)


def _find_caption(items: list[_Item], index: int, consumed: set[int]) -> tuple[str, int | None]:
    for candidate in (index - 1, index + 1):
        if not 0 <= candidate < len(items) or candidate in consumed:
            continue
        neighbour = items[candidate]
        if neighbour.kind is BlockKind.CAPTION:
            return neighbour.text, candidate
    previous = index - 1
    if previous >= 0 and previous not in consumed:
        neighbour = items[previous]
        if neighbour.kind is BlockKind.SECTION_HEADER and _CAPTION_PREFIX.match(neighbour.text):
            return neighbour.text, None
    return "", None


def _adjacent_footnotes(items: list[_Item], index: int) -> tuple[list[str], list[int]]:
    notes: list[str] = []
    indices: list[int] = []
    cursor = index + 1
    while cursor < len(items) and items[cursor].kind is BlockKind.FOOTNOTE:
        notes.append(items[cursor].text)
        indices.append(cursor)
        cursor += 1
    return notes, indices


def _title(items: list[_Item]) -> str:
    for item in items:
        if item.kind in (BlockKind.TITLE, BlockKind.SECTION_HEADER):
            return item.text
    return ""
