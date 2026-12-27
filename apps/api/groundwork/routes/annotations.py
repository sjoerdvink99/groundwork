import uuid

from fastapi import APIRouter, Depends, HTTPException, status

from groundwork.deps import DbSession, get_embedding_repo
from groundwork.domain.annotation import Annotation, AnnotationRequest
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.services.annotation import AnnotationRejectedError, AnnotationService

router = APIRouter(tags=["annotations"])


@router.post(
    "/documents/{document_id}/annotations",
    response_model=Annotation,
    status_code=status.HTTP_201_CREATED,
)
async def create_annotation(
    document_id: uuid.UUID,
    request: AnnotationRequest,
    db: DbSession,
    embedding_repo: EmbeddingRepository = Depends(get_embedding_repo),
) -> Annotation:
    try:
        annotation = await AnnotationService(db, embedding_repo).create(document_id, request)
    except AnnotationRejectedError as exc:
        raise _unprocessable(exc) from exc
    if annotation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    return annotation


@router.delete("/annotations/{component_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_annotation(
    component_id: uuid.UUID,
    db: DbSession,
    embedding_repo: EmbeddingRepository = Depends(get_embedding_repo),
) -> None:
    try:
        removed = await AnnotationService(db, embedding_repo).remove(component_id)
    except AnnotationRejectedError as exc:
        raise _unprocessable(exc) from exc
    if not removed:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Label not found")


def _unprocessable(error: AnnotationRejectedError) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error))
