import uuid
from collections.abc import Sequence
from datetime import date

from groundwork_shared.blocks import BLOCK_SEPARATOR
from groundwork_shared.components import (
    ComponentModel,
    claim_key,
    components_of,
    index_payload,
)
from groundwork_shared.enums import (
    ComponentOrigin,
    ExtractionMethod,
    RebuttalType,
    RelationSource,
    ValidationStatus,
)
from groundwork_shared.grammar import NodeKind, annotation_target
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.annotation import Annotation, AnnotationRequest
from groundwork.infrastructure.embeddings import embed_texts
from groundwork.repositories.annotation import AnnotationRepository
from groundwork.repositories.argument import ArgumentRepository
from groundwork.repositories.document import DocumentRepository
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.repositories.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    DocumentBlockModel,
    DocumentModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    WarrantModel,
)
from groundwork.services.reader.service import ReaderService
from groundwork.services.substrate import SubstrateService


class AnnotationRejectedError(ValueError):
    pass


class AnnotationService:
    def __init__(self, session: AsyncSession, embedding_repo: EmbeddingRepository) -> None:
        self._annotations = AnnotationRepository(session)
        self._arguments = ArgumentRepository(session)
        self._documents = DocumentRepository(session)
        self._reader = ReaderService(session)
        self._substrate = SubstrateService(session, embedding_repo)
        self._embeddings = embedding_repo

    async def create(self, document_id: uuid.UUID, request: AnnotationRequest) -> Annotation | None:
        document = await self._documents.get_by_id(document_id)
        if document is None:
            return None
        target = await self._target(document_id, request)
        text = await self._reader.read_span(document, request.start, request.end)
        if text is None:
            raise AnnotationRejectedError(
                "Select text inside one paragraph. This selection runs across other content."
            )
        [vector] = await embed_texts([text])
        position = await self._substrate.place(document.corpus_id, request.kind, vector)

        argument = target or _new_argument(document, text)
        if target is None:
            await self._annotations.add_argument(argument)
        component = _build(request.kind, argument, text, document.year)
        blocks = await self._documents.list_blocks(document_id)
        component.quote = BLOCK_SEPARATOR.join(b.text for b in blocks)[request.start : request.end]
        component.quote_start, component.quote_end = request.start, request.end
        component.block_id = _block_at(blocks, request.start)
        component.origin = ComponentOrigin.ANNOTATED
        if position:
            component.projection_x, component.projection_y = position
        await self._annotations.add(component)
        await self._embeddings.index(
            component.id, vector, index_payload(request.kind, component, argument, document.year)
        )
        return Annotation(id=component.id, argument_id=argument.id)

    async def remove(self, component_id: uuid.UUID) -> bool:
        component = await self._annotations.find(component_id)
        if component is None:
            return False
        argument = await self._arguments.get_by_id(component.argument_id)
        removed = removed_with(component, components_of(argument) if argument else [])
        await self._annotations.remove(component)
        await self._embeddings.delete_components(removed)
        return True

    async def _target(
        self, document_id: uuid.UUID, request: AnnotationRequest
    ) -> ArgumentModel | None:
        attaches_to = annotation_target(request.kind)
        if attaches_to is None:
            await self._reject_repeated(document_id, request)
            return None
        if request.argument_id is None:
            raise AnnotationRejectedError(f"Choose the claim this {request.kind} belongs to.")
        argument = await self._arguments.get_by_id(request.argument_id)
        if argument is None or argument.document_id != document_id:
            raise AnnotationRejectedError("That claim is not part of this document.")
        if attaches_to not in {kind for kind, _ in components_of(argument)}:
            raise AnnotationRejectedError(
                f"A {request.kind} needs a {attaches_to}, and this argument has none."
            )
        await self._reject_repeated(document_id, request)
        return argument

    async def _reject_repeated(self, document_id: uuid.UUID, request: AnnotationRequest) -> None:
        for argument in await self._arguments.list_by_document(document_id):
            if request.argument_id not in (None, argument.id):
                continue
            for kind, component in components_of(argument):
                if (kind, component.quote_start, component.quote_end) == (
                    request.kind,
                    request.start,
                    request.end,
                ):
                    raise AnnotationRejectedError(f"This text is already labeled as {kind}.")


def removed_with(
    component: ComponentModel, argument: Sequence[tuple[NodeKind, ComponentModel]]
) -> list[uuid.UUID]:
    parts = [part for _, part in argument]
    if isinstance(component, ClaimModel):
        if any(part.origin == ComponentOrigin.EXTRACTED for part in parts):
            raise AnnotationRejectedError(
                "Extracted components now belong to this claim, so it cannot be removed."
            )
        return [part.id for part in parts]
    if any(isinstance(part, BackingModel) and part.warrant_id == component.id for part in parts):
        raise AnnotationRejectedError("Remove the backing of this warrant first.")
    return [component.id]


def _new_argument(document: DocumentModel, claim: str) -> ArgumentModel:
    return ArgumentModel(
        document_id=document.id, corpus_id=document.corpus_id, claim_key=claim_key(claim)
    )


def _build(kind: NodeKind, argument: ArgumentModel, text: str, year: int | None) -> ComponentModel:
    published = date(year, 1, 1) if year else None
    match kind:
        case NodeKind.CLAIM:
            return ClaimModel(argument_id=argument.id, text=text, valid_from=published)
        case NodeKind.GROUNDS:
            return GroundsModel(
                argument_id=argument.id, text=text, is_grounded=True, valid_from=published
            )
        case NodeKind.WARRANT:
            return WarrantModel(
                argument_id=argument.id,
                text=text,
                extraction_method=ExtractionMethod.EXPLICIT,
                validation_status=ValidationStatus.CONFIRMED,
                valid_from=published,
            )
        case NodeKind.BACKING:
            return BackingModel(
                argument_id=argument.id,
                warrant_id=argument.warrants[0].id,
                text=text,
                source=RelationSource.SAME_DOC,
                valid_from=published,
            )
        case NodeKind.QUALIFIER:
            return QualifierModel(argument_id=argument.id, text=text)
        case NodeKind.REBUTTAL:
            return RebuttalModel(
                argument_id=argument.id,
                text=text,
                rebuttal_type=RebuttalType.REBUTTING,
                target_claim_id=argument.claims[0].id,
                introduced_at=published,
            )
        case _:
            raise AnnotationRejectedError(f"{kind} is not a Toulmin component.")


def _block_at(blocks: list[DocumentBlockModel], position: int) -> uuid.UUID | None:
    return next((b.id for b in blocks if b.char_start <= position < b.char_end), None)
