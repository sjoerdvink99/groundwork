import asyncio
import logging
import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from botocore.exceptions import BotoCoreError, ClientError
from groundwork_shared.figures import Figure, find_figures
from groundwork_shared.models import DocumentBlockModel, DocumentModel
from groundwork_shared.pdf import open_pdf, render_region
from sqlalchemy import select

from groundwork_worker._db import get_session
from groundwork_worker._storage import fetch_object

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class FigureSource:
    caption: str
    image: bytes | None


async def load_figures(document_id: uuid.UUID) -> dict[uuid.UUID, FigureSource]:
    async with get_session() as session:
        document = await session.get_one(DocumentModel, document_id)
        rows = await session.scalars(
            select(DocumentBlockModel)
            .where(DocumentBlockModel.document_id == document_id)
            .order_by(DocumentBlockModel.ordinal)
        )
        blocks = list(rows.all())
    ids = {block.ordinal: block.id for block in blocks}
    figures = [figure for figure in find_figures([b.parsed for b in blocks]) if figure.label]
    images = await _images(document, figures)
    return {
        ids[part.ordinal]: FigureSource(" ".join(c.text for c in figure.captions), image)
        for figure, image in zip(figures, images, strict=True)
        for part in figure.captions
    }


async def _images(document: DocumentModel, figures: Sequence[Figure]) -> list[bytes | None]:
    if not figures or not document.filename.lower().endswith(".pdf"):
        return [None] * len(figures)
    try:
        content = await fetch_object(document.storage_key)
    except (BotoCoreError, ClientError) as exc:
        logger.warning("figure_source_missing document=%s error=%s", document.id, exc)
        return [None] * len(figures)
    return await asyncio.to_thread(_render, content, figures)


def _render(content: bytes, figures: Sequence[Figure]) -> list[bytes | None]:
    with open_pdf(content) as pdf:
        return [
            render_region(pdf, figure.anchor.page_no, figure.region)
            if figure.region and figure.anchor.page_no
            else None
            for figure in figures
        ]
