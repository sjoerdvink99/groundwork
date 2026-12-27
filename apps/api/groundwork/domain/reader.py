from typing import Annotated, Literal
from uuid import UUID

from groundwork_shared.enums import ComponentOrigin
from groundwork_shared.grammar import NodeKind
from pydantic import BaseModel, Field


class Mark(BaseModel):
    component_id: UUID
    start: int
    end: int


class SourceRun(BaseModel):
    at: int
    offset: int


class MarkedText(BaseModel):
    text: str
    source: list[SourceRun] = Field(default_factory=list)
    marks: list[Mark] = Field(default_factory=list)


class _Element(BaseModel):
    start: int
    page: int | None = None


class HeadingElement(_Element):
    kind: Literal["heading"] = "heading"
    level: int
    content: MarkedText


class ParagraphElement(_Element):
    kind: Literal["paragraph"] = "paragraph"
    content: MarkedText


class ListElement(_Element):
    kind: Literal["list"] = "list"
    bulleted: bool
    items: list[MarkedText]


class TableCell(BaseModel):
    content: MarkedText
    columns: int = 1


class TableRow(BaseModel):
    cells: list[TableCell]
    is_group: bool = False


class TableElement(_Element):
    kind: Literal["table"] = "table"
    caption: MarkedText | None
    header: list[TableRow]
    rows: list[TableRow]
    notes: list[MarkedText]
    component_ids: list[UUID]


class FigureElement(_Element):
    kind: Literal["figure"] = "figure"
    ordinal: int
    aspect_ratio: float | None
    caption: MarkedText
    component_ids: list[UUID]


class FootnotesElement(_Element):
    kind: Literal["footnotes"] = "footnotes"
    items: list[MarkedText]


class PreformattedElement(_Element):
    kind: Literal["preformatted"] = "preformatted"
    content: MarkedText


ReaderElement = Annotated[
    HeadingElement
    | ParagraphElement
    | ListElement
    | TableElement
    | FigureElement
    | FootnotesElement
    | PreformattedElement,
    Field(discriminator="kind"),
]


def texts_of(element: ReaderElement) -> list[MarkedText]:
    match element:
        case ListElement() | FootnotesElement():
            return element.items
        case TableElement():
            cells = [cell.content for row in (*element.header, *element.rows) for cell in row.cells]
            return [element.caption, *cells] if element.caption else cells
        case FigureElement():
            return [element.caption]
        case _:
            return [element.content]


class ReaderComponent(BaseModel):
    id: UUID
    argument_id: UUID
    component_type: NodeKind
    origin: ComponentOrigin
    text: str


class ReaderPassage(BaseModel):
    argument_id: UUID
    claim: str
    has_warrant: bool
    start: int
    end: int


class DocumentReader(BaseModel):
    document_id: UUID
    extent: int
    elements: list[ReaderElement]
    components: list[ReaderComponent]
    passages: list[ReaderPassage]
