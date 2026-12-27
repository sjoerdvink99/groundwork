import uuid
from itertools import zip_longest

from groundwork.agents.context import OperationContext
from groundwork.agents.handles import load_arguments
from groundwork.domain.search import ComponentHit, SearchResultKind
from groundwork.repositories.models import ArgumentModel
from groundwork.repositories.search import SearchRepository
from groundwork.services.search import component_search

_SEARCH_DEPTH = 60
_POOL_LIMIT = 48
_GROUPED_LIMIT = 12
_PER_DOCUMENT_LIMIT = 12
_ARGUMENT_LOAD_LIMIT = 80
_MIN_EVIDENCE_WORDS = 8
_EVIDENCE_TYPES: tuple[SearchResultKind, ...] = ("grounds", "backing", "rebuttal", "claim")
_TYPE_QUOTA: dict[str, int] = {"grounds": 20, "rebuttal": 12, "claim": 12, "backing": 10}
_COMPONENT_RELATIONSHIPS: dict[str, str] = {
    "grounds": "grounds",
    "backing": "backings",
    "rebuttal": "rebuttals",
    "claim": "claims",
}


def _long_enough(text: str) -> bool:
    return len(text.split()) >= _MIN_EVIDENCE_WORDS


def _normalized(text: str) -> str:
    return " ".join(text.split()).casefold()


def _components_of(argument: ArgumentModel) -> list[ComponentHit]:
    components: list[ComponentHit] = []
    for component_type in _EVIDENCE_TYPES:
        for component in getattr(argument, _COMPONENT_RELATIONSHIPS[component_type]):
            if not _long_enough(component.text):
                continue
            components.append(
                ComponentHit(
                    component_id=component.id,
                    argument_id=argument.id,
                    component_type=component_type,
                    text=component.text,
                )
            )
    return components


def _interleave_by_document(
    candidates: list[ComponentHit], document_of: dict[uuid.UUID, uuid.UUID]
) -> list[ComponentHit]:
    by_document: dict[uuid.UUID | None, list[ComponentHit]] = {}
    for candidate in candidates:
        by_document.setdefault(document_of.get(candidate.argument_id), []).append(candidate)
    ordered: list[ComponentHit] = []
    for round_index in range(max((len(group) for group in by_document.values()), default=0)):
        for group in by_document.values():
            if round_index < len(group):
                ordered.append(group[round_index])
    return ordered


def _apply_quota(
    candidates: list[ComponentHit], document_of: dict[uuid.UUID, uuid.UUID]
) -> list[ComponentHit]:
    taken: dict[str, int] = {}
    per_document: dict[uuid.UUID | None, int] = {}
    selected: list[ComponentHit] = []
    for candidate in candidates:
        document_id = document_of.get(candidate.argument_id)
        drawn = per_document.get(document_id, 0)
        used = taken.get(candidate.component_type, 0)
        if drawn:
            if drawn >= _PER_DOCUMENT_LIMIT:
                continue
            if used >= _TYPE_QUOTA.get(candidate.component_type, _POOL_LIMIT):
                continue
        per_document[document_id] = drawn + 1
        taken[candidate.component_type] = used + 1
        selected.append(candidate)
        if len(selected) >= _POOL_LIMIT:
            break
    return selected


async def _ranked_hits(texts: list[str], ctx: OperationContext) -> list[ComponentHit]:
    search_repo = SearchRepository(ctx.session)
    rankings = [
        await component_search(
            text,
            ctx.corpus_id,
            _EVIDENCE_TYPES,
            ctx.embedding_repo,
            search_repo,
            limit=_SEARCH_DEPTH,
        )
        for text in texts
    ]
    return [hit for round_ in zip_longest(*rankings) for hit in round_ if hit is not None]


async def retrieve_evidence(
    texts: list[str], ctx: OperationContext
) -> tuple[list[ArgumentModel], list[ComponentHit]]:
    restatements = {_normalized(text) for text in texts}
    hits = [
        hit for hit in await _ranked_hits(texts, ctx) if _normalized(hit.text) not in restatements
    ]
    grouped = ctx.grouped_argument_ids()[:_GROUPED_LIMIT]
    argument_ids = list(dict.fromkeys([*grouped, *(hit.argument_id for hit in hits)]))
    arguments = await load_arguments(argument_ids[:_ARGUMENT_LOAD_LIMIT], ctx.session)

    components = {
        argument.id: [
            c for c in _components_of(argument) if _normalized(c.text) not in restatements
        ]
        for argument in arguments
    }
    available = {c.component_id: c for found in components.values() for c in found}
    ranked = [
        *(c for argument_id in grouped for c in components.get(argument_id, [])),
        *(available[hit.component_id] for hit in hits if hit.component_id in available),
    ]
    candidates = list({c.component_id: c for c in ranked}.values())

    document_of = {argument.id: argument.document_id for argument in arguments}
    selected = _apply_quota(_interleave_by_document(candidates, document_of), document_of)
    contributing = {component.argument_id for component in selected}
    return [argument for argument in arguments if argument.id in contributing], selected


def pool_composition(components: list[ComponentHit]) -> str:
    counts: dict[str, int] = {}
    for component in components:
        counts[component.component_type] = counts.get(component.component_type, 0) + 1
    return ", ".join(f"{counts[kind]} {kind}" for kind in _EVIDENCE_TYPES if kind in counts)
