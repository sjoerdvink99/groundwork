import uuid
from collections.abc import Sequence
from itertools import zip_longest

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.search import ComponentHit, SearchResult, SearchResultKind
from groundwork.repositories.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    WarrantModel,
)

_MODELS: tuple[tuple[type, SearchResultKind], ...] = (
    (ClaimModel, "claim"),
    (GroundsModel, "grounds"),
    (WarrantModel, "warrant"),
    (BackingModel, "backing"),
    (QualifierModel, "qualifier"),
    (RebuttalModel, "rebuttal"),
)


_MODELS_BY_KIND: dict[str, type] = {kind: model for model, kind in _MODELS}


class SearchRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def rank_components(
        self,
        corpus_id: uuid.UUID,
        query: str,
        component_types: Sequence[SearchResultKind],
        limit: int,
    ) -> list[ComponentHit]:
        tsquery = func.plainto_tsquery("english", query)
        ranked: list[tuple[float, ComponentHit]] = []
        for kind in component_types:
            model = _MODELS_BY_KIND[kind]
            document = func.to_tsvector("english", model.text)
            rows = (
                await self._session.execute(
                    select(model.id, model.argument_id, model.text, func.ts_rank(document, tsquery))
                    .join(ArgumentModel, model.argument_id == ArgumentModel.id)
                    .where(ArgumentModel.corpus_id == corpus_id, document.op("@@")(tsquery))
                    .order_by(func.ts_rank(document, tsquery).desc(), model.id)
                    .limit(limit)
                )
            ).all()
            ranked.extend(
                (
                    float(rank),
                    ComponentHit(
                        component_id=row_id,
                        argument_id=argument_id,
                        component_type=kind,
                        text=text,
                    ),
                )
                for row_id, argument_id, text, rank in rows
            )
        ranked.sort(key=lambda entry: (-entry[0], entry[1].component_id))
        return [hit for _, hit in ranked[:limit]]

    async def search(self, corpus_id: uuid.UUID, query: str, limit: int) -> list[SearchResult]:
        by_kind: list[list[SearchResult]] = []
        for model, kind in _MODELS:
            rows = await self._session.execute(
                select(model.id, model.argument_id, model.text, ArgumentModel.document_id)
                .join(ArgumentModel, model.argument_id == ArgumentModel.id)
                .where(
                    ArgumentModel.corpus_id == corpus_id,
                    model.text.icontains(query, autoescape=True),
                )
                .order_by(model.id)
                .limit(limit)
            )
            by_kind.append(
                [
                    SearchResult(
                        kind=kind,
                        id=str(row_id),
                        argument_id=str(argument_id),
                        document_id=str(document_id),
                        text=text,
                    )
                    for row_id, argument_id, text, document_id in rows.all()
                ]
            )
        rounds = zip_longest(*by_kind)
        return [result for round_ in rounds for result in round_ if result is not None][:limit]
