from pydantic import BaseModel, Field

from groundwork_shared.enums import BlockKind

BLOCK_SEPARATOR = "\n\n"


class BoundingBox(BaseModel):
    left: float
    top: float
    right: float
    bottom: float

    @property
    def width(self) -> float:
        return self.right - self.left

    @property
    def height(self) -> float:
        return self.top - self.bottom


class TableData(BaseModel):
    markdown: str
    num_rows: int
    num_cols: int
    caption: str = ""
    footnotes: list[str] = Field(default_factory=list)
    truncated: bool = False


class ParsedBlock(BaseModel):
    ordinal: int
    kind: BlockKind
    text: str
    section_path: list[str] = Field(default_factory=list)
    page_no: int | None = None
    bbox: BoundingBox | None = None
    char_start: int
    char_end: int
    self_ref: str = ""
    table: TableData | None = None


class ParsedDocument(BaseModel):
    text: str
    blocks: list[ParsedBlock]
    title: str = ""
    page_count: int = 0


def assemble_text(texts: list[str]) -> tuple[str, list[tuple[int, int]]]:
    spans: list[tuple[int, int]] = []
    cursor = 0
    for index, text in enumerate(texts):
        if index:
            cursor += len(BLOCK_SEPARATOR)
        spans.append((cursor, cursor + len(text)))
        cursor += len(text)
    return BLOCK_SEPARATOR.join(texts), spans
