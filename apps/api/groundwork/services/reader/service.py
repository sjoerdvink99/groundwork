import asyncio
import logging
import uuid
from collections.abc import Sequence

from botocore.exceptions import BotoCoreError, ClientError
from groundwork_shared.blocks import BoundingBox, ParsedBlock, TableData
from groundwork_shared.enums import BlockKind
from groundwork_shared.grammar import NodeKind
from groundwork_shared.pdf import open_pdf, page_texts, render_region
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.reader import (
    DocumentReader,
    ReaderComponent,
    ReaderElement,
    ReaderPassage,
)
from groundwork.infrastructure.minio import read_object
from groundwork.repositories.argument import ArgumentRepository
from groundwork.repositories.document import DocumentRepository
from groundwork.repositories.models import ArgumentModel, DocumentBlockModel, DocumentModel
from groundwork.services.reader.composition import compose
from groundwork.services.reader.figures import find_figures
from groundwork.services.reader.source_text import Quote

logger = logging.getLogger(__name__)


class ReaderService:
    def __init__(self, session: AsyncSession) -> None:
        self._documents = DocumentRepository(session)
        self._arguments = ArgumentRepository(session)

    async def read(self, document_id: uuid.UUID) -> DocumentReader | None:
        document = await self._documents.get_by_id(document_id)
        if document is None:
            return None
        blocks = [_to_block(b) for b in await self._documents.list_blocks(document_id)]
        arguments = await self._arguments.list_by_document(document_id)
        components, quotes = _quoted_components(arguments)
        content = await _stored_pdf(document) if blocks else None
        return DocumentReader(
            document_id=document_id,
            extent=blocks[-1].char_end if blocks else 0,
            elements=await asyncio.to_thread(_compose, blocks, quotes, content),
            components=components,
            passages=[
                ReaderPassage(argument_id=a.id, start=a.segment.char_start, end=a.segment.char_end)
                for a in arguments
            ],
        )

    async def figure(self, document_id: uuid.UUID, ordinal: int) -> bytes | None:
        document = await self._documents.get_by_id(document_id)
        if document is None:
            return None
        blocks = [_to_block(b) for b in await self._documents.list_blocks(document_id)]
        figure = next((f for f in find_figures(blocks) if f.anchor.ordinal == ordinal), None)
        if figure is None or figure.region is None or figure.anchor.page_no is None:
            return None
        content = await _stored_pdf(document)
        if content is None:
            return None
        return await asyncio.to_thread(_render, content, figure.anchor.page_no, figure.region)


async def _stored_pdf(document: DocumentModel) -> bytes | None:
    if not document.filename.lower().endswith(".pdf"):
        return None
    try:
        return await read_object(document.storage_key)
    except (BotoCoreError, ClientError) as exc:
        logger.warning("reader_source_missing document=%s error=%s", document.id, exc)
        return None


def _compose(
    blocks: Sequence[ParsedBlock], quotes: Sequence[Quote], content: bytes | None
) -> list[ReaderElement]:
    pages: list[str] = []
    if content:
        with open_pdf(content) as pdf:
            pages = page_texts(pdf)
    return compose(blocks, quotes, pages)


def _render(content: bytes, page_no: int, region: BoundingBox) -> bytes:
    with open_pdf(content) as pdf:
        return render_region(pdf, page_no, region)


def _to_block(row: DocumentBlockModel) -> ParsedBlock:
    return ParsedBlock(
        ordinal=row.ordinal,
        kind=BlockKind(row.kind),
        text=row.text,
        section_path=row.section_path,
        page_no=row.page_no,
        bbox=BoundingBox.model_validate(row.bbox) if row.bbox else None,
        char_start=row.char_start,
        char_end=row.char_end,
        self_ref=row.self_ref,
        table=TableData.model_validate(row.table_data) if row.table_data else None,
    )


def _quoted_components(
    arguments: Sequence[ArgumentModel],
) -> tuple[list[ReaderComponent], list[Quote]]:
    components: list[ReaderComponent] = []
    quotes: list[Quote] = []
    for argument in arguments:
        by_kind = {
            NodeKind.CLAIM: argument.claims,
            NodeKind.GROUNDS: argument.grounds,
            NodeKind.WARRANT: argument.warrants,
            NodeKind.BACKING: argument.backings,
            NodeKind.QUALIFIER: argument.qualifiers,
            NodeKind.REBUTTAL: argument.rebuttals,
        }
        for kind, records in by_kind.items():
            for record in records:
                if record.quote_start is None or record.quote_end is None:
                    continue
                quotes.append(Quote(record.id, record.quote_start, record.quote_end))
                components.append(
                    ReaderComponent(
                        id=record.id,
                        argument_id=argument.id,
                        component_type=kind,
                        text=record.text,
                    )
                )
    return components, quotes
