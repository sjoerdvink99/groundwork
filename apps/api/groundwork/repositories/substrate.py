import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.repositories.models import (
    BackingModel,
    ClaimModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    WarrantModel,
)

MODEL_BY_COMPONENT_TYPE: dict[str, type] = {
    "claim": ClaimModel,
    "grounds": GroundsModel,
    "warrant": WarrantModel,
    "backing": BackingModel,
    "qualifier": QualifierModel,
    "rebuttal": RebuttalModel,
}


@dataclass(frozen=True)
class ComponentPoint:
    id: uuid.UUID
    argument_id: uuid.UUID
    component_type: str
    text: str
    x: float
    y: float


class SubstrateRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def component_points(
        self, component_ids: Sequence[uuid.UUID], component_types: Sequence[str]
    ) -> list[ComponentPoint]:
        if not component_ids:
            return []
        points: list[ComponentPoint] = []
        for component_type in component_types:
            model = MODEL_BY_COMPONENT_TYPE[component_type]
            rows = (
                (
                    await self._session.execute(
                        select(model).where(
                            model.id.in_(component_ids),
                            model.projection_x.is_not(None),
                            model.projection_y.is_not(None),
                        )
                    )
                )
                .scalars()
                .all()
            )
            points.extend(
                ComponentPoint(
                    id=r.id,
                    argument_id=r.argument_id,
                    component_type=component_type,
                    text=r.text,
                    x=r.projection_x,
                    y=r.projection_y,
                )
                for r in rows
                if r.projection_x is not None and r.projection_y is not None
            )
        return points
