import uuid
from dataclasses import dataclass, field

from groundwork_shared.blocks import TableData
from groundwork_shared.enums import SegmentKind
from groundwork_shared.models import DocumentBlockModel, DocumentModel, SegmentModel
from sqlalchemy import select

from groundwork_worker._db import get_session
from groundwork_worker.prompts.schemas import (
    ImplicitWarrantOutput,
    ToulminExtractionOutput,
    WarrantOutput,
)


@dataclass
class Segment:
    id: uuid.UUID
    ordinal: int
    kind: SegmentKind
    text: str
    char_start: int
    char_end: int
    section_path: list[str]
    block_ids: list[int]


@dataclass
class Block:
    id: uuid.UUID
    ordinal: int
    text: str
    char_start: int
    char_end: int
    section_path: list[str]
    table: TableData | None


@dataclass
class Anchor:
    quote: str | None = None
    start: int | None = None
    end: int | None = None
    block_id: uuid.UUID | None = None


@dataclass
class StoredArgument:
    argument_id: uuid.UUID
    claim_text: str


@dataclass
class Extraction:
    segment: Segment
    output: ToulminExtractionOutput | None
    warrants: dict[int, WarrantOutput | ImplicitWarrantOutput | None] = field(default_factory=dict)


async def load_segments(document_id: str) -> list[Segment]:
    async with get_session() as session:
        result = await session.execute(
            select(SegmentModel)
            .where(SegmentModel.document_id == uuid.UUID(document_id))
            .order_by(SegmentModel.ordinal)
        )
        return [
            Segment(
                id=row.id,
                ordinal=row.ordinal,
                kind=SegmentKind(row.kind),
                text=row.text,
                char_start=row.char_start,
                char_end=row.char_end,
                section_path=row.section_path,
                block_ids=row.block_ids,
            )
            for row in result.scalars().all()
        ]


async def load_blocks(document_id: str) -> list[Block]:
    async with get_session() as session:
        result = await session.execute(
            select(DocumentBlockModel)
            .where(DocumentBlockModel.document_id == uuid.UUID(document_id))
            .order_by(DocumentBlockModel.ordinal)
        )
        return [
            Block(
                id=row.id,
                ordinal=row.ordinal,
                text=row.text,
                char_start=row.char_start,
                char_end=row.char_end,
                section_path=row.section_path,
                table=TableData.model_validate(row.table_data) if row.table_data else None,
            )
            for row in result.scalars().all()
        ]


async def load_document_year(document_id: str) -> int | None:
    async with get_session() as session:
        result = await session.execute(
            select(DocumentModel.year).where(DocumentModel.id == uuid.UUID(document_id))
        )
        return result.scalar_one_or_none()


def block_at(blocks: list[Block], position: int) -> uuid.UUID | None:
    for block in blocks:
        if block.char_start <= position < block.char_end:
            return block.id
    return None


def table_of(segment: Segment, by_ordinal: dict[int, Block]) -> TableData | None:
    for ordinal in segment.block_ids:
        block = by_ordinal.get(ordinal)
        if block and block.table:
            return block.table
    return None


def block_of(segment: Segment, by_ordinal: dict[int, Block]) -> Block | None:
    for ordinal in segment.block_ids:
        block = by_ordinal.get(ordinal)
        if block:
            return block
    return None
