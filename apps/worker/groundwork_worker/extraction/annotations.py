import uuid
from collections.abc import Sequence

from groundwork_shared.blocks import BLOCK_SEPARATOR
from groundwork_shared.components import MODEL_BY_KIND, ComponentModel, components_of
from groundwork_shared.enums import ComponentOrigin
from groundwork_shared.models import ArgumentModel, CrossDocRelationModel, DocumentBlockModel
from sqlalchemy import delete, or_, select, union
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from groundwork_worker.quotes import locate


async def keep_annotated_arguments(session: AsyncSession, document_id: uuid.UUID) -> list[str]:
    arguments = await _annotated_arguments(session, document_id)
    if not arguments:
        return []
    blocks = await session.scalars(
        select(DocumentBlockModel)
        .where(DocumentBlockModel.document_id == document_id)
        .order_by(DocumentBlockModel.ordinal)
    )
    ordered = list(blocks.all())
    text = BLOCK_SEPARATOR.join(block.text for block in ordered)
    for argument in arguments:
        argument.segment = None
        for _, component in components_of(argument):
            anchor_again(component, text, ordered)

    kept = [argument.id for argument in arguments]
    await session.execute(
        delete(CrossDocRelationModel).where(
            or_(
                CrossDocRelationModel.source_argument_id.in_(kept),
                CrossDocRelationModel.target_argument_id.in_(kept),
            )
        )
    )
    await session.flush()
    return [str(argument_id) for argument_id in kept]


async def _annotated_arguments(
    session: AsyncSession, document_id: uuid.UUID
) -> Sequence[ArgumentModel]:
    annotated = union(
        *(
            select(model.argument_id).where(model.origin == ComponentOrigin.ANNOTATED)
            for model in MODEL_BY_KIND.values()
        )
    )
    result = await session.scalars(
        select(ArgumentModel)
        .where(ArgumentModel.document_id == document_id, ArgumentModel.id.in_(annotated))
        .options(
            selectinload(ArgumentModel.claims),
            selectinload(ArgumentModel.grounds),
            selectinload(ArgumentModel.warrants),
            selectinload(ArgumentModel.backings),
            selectinload(ArgumentModel.qualifiers),
            selectinload(ArgumentModel.rebuttals),
            selectinload(ArgumentModel.segment),
        )
    )
    return result.all()


def anchor_again(
    component: ComponentModel, text: str, blocks: Sequence[DocumentBlockModel]
) -> None:
    if not component.quote:
        return
    start, end = component.quote_start, component.quote_end
    if start is None or end is None or text[start:end] != component.quote:
        start, end = locate(text, component.quote) or (None, None)
    component.quote_start, component.quote_end = start, end
    component.block_id = next(
        (b.id for b in blocks if start is not None and b.char_start <= start < b.char_end), None
    )
    if start is not None:
        component.quote = text[start:end]
