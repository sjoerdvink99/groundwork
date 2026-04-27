import asyncio
import hashlib
import logging
import uuid
from io import BytesIO

from groundwork_shared.enums import RetractionStatus
from groundwork_shared.measure import measure_document
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.config import settings
from groundwork.domain.entities import ArgumentSpan, DocumentRead
from groundwork.infrastructure.minio import get_minio_client
from groundwork.repositories.document import DocumentRepository
from groundwork.repositories.models import DocumentModel

logger = logging.getLogger(__name__)


async def _measure_text(filename: str, content: bytes) -> int:
    try:
        measure = await asyncio.to_thread(measure_document, filename, content)
        return measure.char_count
    except Exception as exc:
        logger.warning("upload_measure_failed filename=%s error=%s", filename, type(exc).__name__)
        return 0


class DocumentService:
    def __init__(self, session: AsyncSession) -> None:
        self._repo = DocumentRepository(session)

    async def upload(
        self,
        corpus_id: uuid.UUID,
        filename: str,
        content: bytes,
    ) -> DocumentRead:
        content_hash = hashlib.sha256(content).hexdigest()
        storage_key = f"{corpus_id}/{content_hash}/{filename}"

        char_count = await _measure_text(filename, content)

        client = get_minio_client()
        await asyncio.to_thread(
            client.put_object,
            Bucket=settings.minio_bucket,
            Key=storage_key,
            Body=BytesIO(content),
            ContentLength=len(content),
        )

        doc = await self._repo.create(
            corpus_id=corpus_id,
            filename=filename,
            content_hash=content_hash,
            storage_key=storage_key,
            char_count=char_count,
        )
        return self._to_read(doc)

    async def get(self, document_id: uuid.UUID) -> DocumentRead | None:
        doc = await self._repo.get_by_id(document_id)
        if not doc:
            return None
        spans = await self._repo.argument_spans([doc.id])
        return self._to_read(doc, spans.get(doc.id, []))

    async def list_by_corpus(self, corpus_id: uuid.UUID) -> list[DocumentRead]:
        docs = await self._repo.list_by_corpus(corpus_id)
        spans = await self._repo.argument_spans([d.id for d in docs])
        return [self._to_read(d, spans.get(d.id, [])) for d in docs]

    async def delete(self, document_id: uuid.UUID) -> bool:
        doc = await self._repo.get_by_id(document_id)
        if not doc:
            return False
        client = get_minio_client()
        await asyncio.to_thread(
            client.delete_object,
            Bucket=settings.minio_bucket,
            Key=doc.storage_key,
        )
        await self._repo.delete(document_id)
        return True

    def _to_read(
        self, doc: DocumentModel, spans: list[tuple[uuid.UUID, int, int]] | None = None
    ) -> DocumentRead:
        return DocumentRead(
            argument_spans=[
                ArgumentSpan(argument_id=argument_id, start=start, end=end)
                for argument_id, start, end in spans or []
            ],
            id=doc.id,
            corpus_id=doc.corpus_id,
            filename=doc.filename,
            title=doc.title,
            authors=doc.authors,
            year=doc.year,
            doi=doc.doi,
            source_type=doc.source_type,
            sentence_count=doc.sentence_count,
            char_count=doc.char_count,
            created_at=doc.created_at,
            publication_date=doc.publication_date,
            retraction_status=RetractionStatus(doc.retraction_status),
        )
