import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from groundwork_shared.entities import CorpusContext
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.deps import get_db
from groundwork.domain.entities import CorpusCreate, CorpusRead
from groundwork.services.corpus import CorpusService

router = APIRouter(prefix="/corpora", tags=["corpora"])


@router.post("", response_model=CorpusRead, status_code=status.HTTP_201_CREATED)
async def create_corpus(data: CorpusCreate, db: AsyncSession = Depends(get_db)) -> CorpusRead:
    service = CorpusService(db)
    return await service.create(data)


@router.get("", response_model=list[CorpusRead])
async def list_corpora(db: AsyncSession = Depends(get_db)) -> list[CorpusRead]:
    service = CorpusService(db)
    return await service.list_all()


@router.get("/{corpus_id}", response_model=CorpusRead)
async def get_corpus(corpus_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> CorpusRead:
    service = CorpusService(db)
    corpus = await service.get(corpus_id)
    if not corpus:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Corpus not found")
    return corpus


@router.patch("/{corpus_id}/context", response_model=CorpusRead)
async def update_corpus_context(
    corpus_id: uuid.UUID,
    context: CorpusContext | None,
    db: AsyncSession = Depends(get_db),
) -> CorpusRead:
    service = CorpusService(db)
    corpus = await service.update_context(corpus_id, context)
    if not corpus:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Corpus not found")
    return corpus


@router.delete("/{corpus_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_corpus(corpus_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> None:
    service = CorpusService(db)
    deleted = await service.delete(corpus_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Corpus not found")
