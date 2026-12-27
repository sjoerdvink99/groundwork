from typing import Annotated, Literal
from uuid import UUID

from groundwork_shared.grammar import NodeKind
from pydantic import BaseModel, Field


class Mark(BaseModel):
    component_id: UUID
    start: int
    end: int


class MarkedText(BaseModel):
    text: str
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


class ReaderComponent(BaseModel):
    id: UUID
    argument_id: UUID
    component_type: NodeKind
    text: str


class ReaderPassage(BaseModel):
    argument_id: UUID
    start: int
    end: int


class DocumentReader(BaseModel):
    document_id: UUID
    extent: int
    elements: list[ReaderElement]
    components: list[ReaderComponent]
    passages: list[ReaderPassage]
