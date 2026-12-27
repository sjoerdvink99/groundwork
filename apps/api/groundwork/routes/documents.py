import uuid

from fastapi import APIRouter, File, HTTPException, Response, UploadFile, status

from groundwork.deps import DbSession
from groundwork.domain.entities import DocumentRead
from groundwork.domain.reader import DocumentReader
from groundwork.services.document import DocumentService
from groundwork.services.reader.service import ReaderService

router = APIRouter(tags=["documents"])


@router.post(
    "/corpora/{corpus_id}/documents",
    response_model=DocumentRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    corpus_id: uuid.UUID,
    db: DbSession,
    file: UploadFile = File(...),
) -> DocumentRead:
    content = await file.read()
    service = DocumentService(db)
    return await service.upload(corpus_id, file.filename or "upload", content)


@router.get("/corpora/{corpus_id}/documents", response_model=list[DocumentRead])
async def list_documents(corpus_id: uuid.UUID, db: DbSession) -> list[DocumentRead]:
    service = DocumentService(db)
    return await service.list_by_corpus(corpus_id)


@router.get("/documents/{document_id}/reader", response_model=DocumentReader)
async def get_document_reader(document_id: uuid.UUID, db: DbSession) -> DocumentReader:
    reader = await ReaderService(db).read(document_id)
    if reader is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    return reader


@router.get("/documents/{document_id}/figures/{ordinal}", response_class=Response)
async def get_document_figure(document_id: uuid.UUID, ordinal: int, db: DbSession) -> Response:
    image = await ReaderService(db).figure(document_id, ordinal)
    if image is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Figure not found")
    return Response(
        content=image,
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: uuid.UUID, db: DbSession) -> None:
    service = DocumentService(db)
    deleted = await service.delete(document_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
