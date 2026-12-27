import asyncio
import logging
import uuid
from collections.abc import Sequence

from botocore.exceptions import BotoCoreError, ClientError
from groundwork_shared.blocks import BoundingBox, ParsedBlock
from groundwork_shared.components import components_of
from groundwork_shared.enums import ComponentOrigin, GroundsType
from groundwork_shared.figures import find_figures
from groundwork_shared.pdf import open_pdf, page_texts, render_region
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.reader import (
    DocumentReader,
    ReaderComponent,
    ReaderElement,
    ReaderPassage,
    texts_of,
)
from groundwork.infrastructure.minio import read_object
from groundwork.repositories.argument import ArgumentRepository
from groundwork.repositories.document import DocumentRepository
from groundwork.repositories.models import ArgumentModel, DocumentModel, GroundsModel
from groundwork.services.reader.composition import compose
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
        blocks = [b.parsed for b in await self._documents.list_blocks(document_id)]
        arguments = await self._arguments.list_by_document(document_id)
        components, quotes = _quoted_components(arguments)
        content = await _stored_pdf(document) if blocks else None
        return DocumentReader(
            document_id=document_id,
            extent=blocks[-1].char_end if blocks else 0,
            elements=await asyncio.to_thread(_compose, blocks, quotes, content),
            components=components,
            passages=_passages(arguments),
        )

    async def read_span(self, document: DocumentModel, start: int, end: int) -> str | None:
        blocks = [b.parsed for b in await self._documents.list_blocks(document.id)]
        selection = Quote(uuid.uuid4(), start, end)
        content = await _stored_pdf(document)
        elements = await asyncio.to_thread(_compose, blocks, [selection], content)
        marked = [
            text.text[mark.start : mark.end]
            for element in elements
            for text in texts_of(element)
            for mark in text.marks
        ]
        return marked[0] if len(marked) == 1 else None

    async def figure(self, document_id: uuid.UUID, ordinal: int) -> bytes | None:
        document = await self._documents.get_by_id(document_id)
        if document is None:
            return None
        blocks = [b.parsed for b in await self._documents.list_blocks(document_id)]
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


def _quoted_components(
    arguments: Sequence[ArgumentModel],
) -> tuple[list[ReaderComponent], list[Quote]]:
    components: list[ReaderComponent] = []
    quotes: list[Quote] = []
    for argument in arguments:
        for kind, component in components_of(argument):
            if component.quote_start is None or component.quote_end is None:
                continue
            reads_figure = (
                isinstance(component, GroundsModel) and component.grounds_type == GroundsType.FIGURE
            )
            quotes.append(
                Quote(component.id, component.quote_start, component.quote_end, reads_figure)
            )
            components.append(
                ReaderComponent(
                    id=component.id,
                    argument_id=argument.id,
                    component_type=kind,
                    origin=ComponentOrigin(component.origin),
                    text=component.text,
                )
            )
    return components, quotes


def _passages(arguments: Sequence[ArgumentModel]) -> list[ReaderPassage]:
    return [
        ReaderPassage(
            argument_id=argument.id,
            claim=argument.claims[0].text,
            has_warrant=bool(argument.warrants),
            start=argument.span[0],
            end=argument.span[1],
        )
        for argument in arguments
        if argument.span and argument.claims
    ]
