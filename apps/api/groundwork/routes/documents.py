import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.deps import get_db
from groundwork.domain.entities import DocumentRead, DocumentReader
from groundwork.services.argument import ArgumentService
from groundwork.services.document import DocumentService

router = APIRouter(tags=["documents"])


@router.post(
    "/corpora/{corpus_id}/documents",
    response_model=DocumentRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    corpus_id: uuid.UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
) -> DocumentRead:
    content = await file.read()
    service = DocumentService(db)
    return await service.upload(corpus_id, file.filename or "upload", content)


@router.get("/corpora/{corpus_id}/documents", response_model=list[DocumentRead])
async def list_documents(
    corpus_id: uuid.UUID, db: AsyncSession = Depends(get_db)
) -> list[DocumentRead]:
    service = DocumentService(db)
    return await service.list_by_corpus(corpus_id)


@router.get("/documents/{document_id}", response_model=DocumentRead)
async def get_document(document_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> DocumentRead:
    service = DocumentService(db)
    doc = await service.get(document_id)
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    return doc


@router.get("/documents/{document_id}/reader", response_model=DocumentReader)
async def get_document_reader(
    document_id: uuid.UUID, db: AsyncSession = Depends(get_db)
) -> DocumentReader:
    service = ArgumentService(db)
    return await service.get_document_reader(document_id)


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> None:
    service = DocumentService(db)
    deleted = await service.delete(document_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
