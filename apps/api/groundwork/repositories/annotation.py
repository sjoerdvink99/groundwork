import uuid

from groundwork_shared.components import MODEL_BY_KIND, ComponentModel
from groundwork_shared.enums import ComponentOrigin
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.repositories.models import ArgumentModel, ClaimModel


class AnnotationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def find(self, component_id: uuid.UUID) -> ComponentModel | None:
        for model in MODEL_BY_KIND.values():
            component = await self._session.get(model, component_id)
            if component and component.origin == ComponentOrigin.ANNOTATED:
                return component
        return None

    async def add_argument(self, argument: ArgumentModel) -> None:
        self._session.add(argument)
        await self._session.flush()

    async def add(self, component: ComponentModel) -> None:
        self._session.add(component)
        await self._session.flush()

    async def remove(self, component: ComponentModel) -> None:
        if isinstance(component, ClaimModel):
            await self._session.delete(
                await self._session.get_one(ArgumentModel, component.argument_id)
            )
        else:
            await self._session.delete(component)
        await self._session.commit()
