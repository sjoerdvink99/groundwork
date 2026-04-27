import asyncio
import uuid
from dataclasses import dataclass, field
from typing import Any

from groundwork_shared.enums import OperationType, Stance

from groundwork.agents.context import AuthoredClaimInput, OperationContext
from groundwork.agents.handles import HandleTable, build_handle_table, load_arguments
from groundwork.agents.operations import OperationOutcome
from groundwork.agents.stance import StanceJudgment, classify_impacts, classify_stances
from groundwork.domain.hypothesis import (
    ReweighHypothesisResult,
    ReweighRequest,
    ReweighResponse,
)
from groundwork.domain.search import ComponentHit, SearchResultKind
from groundwork.llm.provider import LLMProvider
from groundwork.repositories.models import ArgumentModel
from groundwork.repositories.search import SearchRepository
from groundwork.services.search import component_search

_PER_QUERY_LIMIT = 12
_POOL_LIMIT = 24
_GROUPED_LIMIT = 12
_TEXT_PREVIEW = 240
_MIN_EVIDENCE_WORDS = 8
_HYPOTHESIS_NS = uuid.UUID("6f9619ff-8b86-d011-b42d-00cf4fc964ff")

_EVIDENCE_TYPES: tuple[SearchResultKind, ...] = ("grounds", "backing", "rebuttal", "claim")
_TYPE_QUOTA: dict[str, int] = {"grounds": 10, "rebuttal": 6, "claim": 6, "backing": 5}
_COMPONENT_RELATIONSHIPS: dict[str, str] = {
    "grounds": "grounds",
    "backing": "backings",
    "rebuttal": "rebuttals",
    "claim": "claims",
}


@dataclass
class ScoredHypothesis:
    id: str
    label: str
    text: str
    pieces: list[dict[str, Any]]
    support_count: int
    attack_count: int
    neutral_count: int
    stances: dict[str, StanceJudgment] = field(default_factory=dict)

    @property
    def margin(self) -> int:
        return self.support_count - self.attack_count


def _hypothesis_node_id(authored_id: str) -> uuid.UUID:
    return uuid.uuid5(_HYPOTHESIS_NS, authored_id)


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


def _apply_quota(candidates: list[ComponentHit]) -> list[ComponentHit]:
    taken: dict[str, int] = {}
    selected: list[ComponentHit] = []
    for candidate in candidates:
        used = taken.get(candidate.component_type, 0)
        if used >= _TYPE_QUOTA.get(candidate.component_type, _POOL_LIMIT):
            continue
        taken[candidate.component_type] = used + 1
        selected.append(candidate)
        if len(selected) >= _POOL_LIMIT:
            break
    return selected


async def _retrieve_evidence(
    texts: list[str], ctx: OperationContext
) -> tuple[list[ArgumentModel], list[ComponentHit]]:
    search_repo = SearchRepository(ctx.session)
    restatements = {_normalized(text) for text in texts}
    hits: list[ComponentHit] = []
    seen_components: set[uuid.UUID] = set()
    for text in texts:
        for hit in await component_search(
            text,
            ctx.corpus_id,
            _EVIDENCE_TYPES,
            ctx.embedding_repo,
            search_repo,
            limit=_PER_QUERY_LIMIT,
        ):
            if hit.component_id in seen_components or _normalized(hit.text) in restatements:
                continue
            seen_components.add(hit.component_id)
            hits.append(hit)

    grouped = ctx.grouped_argument_ids()[:_GROUPED_LIMIT]
    ordered_arguments: list[uuid.UUID] = list(grouped)
    seen_arguments: set[uuid.UUID] = set(grouped)
    for hit in hits:
        if hit.argument_id not in seen_arguments:
            seen_arguments.add(hit.argument_id)
            ordered_arguments.append(hit.argument_id)

    arguments = await load_arguments(ordered_arguments, ctx)
    if not arguments:
        return [], []

    by_argument = {arg.id: arg for arg in arguments}
    available = {
        component.component_id: component for arg in arguments for component in _components_of(arg)
    }

    candidates: list[ComponentHit] = []
    picked: set[uuid.UUID] = set()
    for argument_id in grouped:
        for component in (
            _components_of(by_argument[argument_id]) if argument_id in by_argument else []
        ):
            if component.component_id in picked or _normalized(component.text) in restatements:
                continue
            picked.add(component.component_id)
            candidates.append(component)
    for hit in hits:
        component = available.get(hit.component_id)
        if component is None or component.component_id in picked:
            continue
        if _normalized(component.text) in restatements:
            continue
        picked.add(component.component_id)
        candidates.append(component)

    selected = _apply_quota(candidates)
    contributing = {component.argument_id for component in selected}
    return [arg for arg in arguments if arg.id in contributing], selected


def _theme_by_argument(ctx: OperationContext) -> dict[uuid.UUID, str]:
    themes: dict[uuid.UUID, str] = {}
    for group in ctx.semantic_groups:
        for argument_id in group.argument_ids:
            themes.setdefault(argument_id, group.label)
    return themes


def _organization_block(arguments: list[ArgumentModel], ctx: OperationContext) -> str | None:
    if not ctx.semantic_groups:
        return None
    present = {arg.id for arg in arguments}
    lines: list[str] = []
    for group in ctx.semantic_groups:
        count = sum(1 for argument_id in group.argument_ids if argument_id in present)
        if count:
            lines.append(f'- "{group.label}" ({count} candidate{"s" if count != 1 else ""})')
    return "\n".join(lines) if lines else None


def _tagged_candidates(components: list[ComponentHit], themes: dict[uuid.UUID, str]) -> list[str]:
    candidates: list[str] = []
    for component in components:
        theme = themes.get(component.argument_id)
        prefix = (
            f"[{theme}] ({component.component_type}) "
            if theme
            else f"({component.component_type}) "
        )
        candidates.append(f"{prefix}{component.text}")
    return candidates


def _theme_contributions(
    pieces: list[dict[str, Any]],
    support_key: str = "supporting",
    oppose_key: str = "opposing",
) -> list[dict[str, Any]]:
    by_label: dict[str, dict[str, Any]] = {}
    for piece in pieces:
        label = piece.get("theme")
        if not label:
            continue
        entry = by_label.setdefault(
            label,
            {"label": label, "argument_count": 0, support_key: 0, oppose_key: 0},
        )
        entry["argument_count"] += 1
        if piece["stance"] == "support":
            entry[support_key] += 1
        elif piece["stance"] == "attack":
            entry[oppose_key] += 1
    return sorted(by_label.values(), key=lambda e: e["argument_count"], reverse=True)


def _theme_context(themes: list[dict[str, Any]], support_key: str, oppose_key: str) -> list[str]:
    if not themes:
        return []
    lines = ["Analyst themes represented in this evidence:"]
    for theme in themes:
        lines.append(
            f'- "{theme["label"]}": {theme["argument_count"]} candidate(s), '
            f"{theme[support_key]} {support_key}, {theme[oppose_key]} {oppose_key}"
        )
    return lines


def _piece(
    component: ComponentHit,
    judgment: StanceJudgment,
    table: HandleTable,
    themes: dict[uuid.UUID, str] | None,
) -> dict[str, Any]:
    return {
        "argument_id": str(component.argument_id),
        "component_id": str(component.component_id),
        "component_type": component.component_type,
        "handle": table.tag_for_component(component.component_id)
        or table.tag_for(component.argument_id)
        or "",
        "text": component.text[:_TEXT_PREVIEW],
        "stance": judgment.stance.value,
        "confidence": round(judgment.confidence, 3),
        "rationale": judgment.rationale,
        "theme": (themes or {}).get(component.argument_id),
    }


def _score_hypothesis(
    authored: AuthoredClaimInput,
    label: str,
    components: list[ComponentHit],
    judgments: list[StanceJudgment],
    table: HandleTable,
    themes: dict[uuid.UUID, str] | None = None,
) -> ScoredHypothesis:
    stance_by_component: dict[str, StanceJudgment] = {}
    pieces: list[dict[str, Any]] = []
    support_count = attack_count = neutral_count = 0
    for component, judg in zip(components, judgments):
        stance_by_component[str(component.component_id)] = judg
        if judg.stance == Stance.SUPPORT:
            support_count += 1
        elif judg.stance == Stance.ATTACK:
            attack_count += 1
        else:
            neutral_count += 1
        pieces.append(_piece(component, judg, table, themes))

    return ScoredHypothesis(
        id=authored.id,
        label=label,
        text=authored.text,
        pieces=pieces,
        support_count=support_count,
        attack_count=attack_count,
        neutral_count=neutral_count,
        stances=stance_by_component,
    )


def _sorted_pieces(pieces: list[dict[str, Any]], stance: str) -> list[dict[str, Any]]:
    filtered = [p for p in pieces if p["stance"] == stance]
    filtered.sort(key=lambda p: p["confidence"], reverse=True)
    return filtered


def _hypothesis_summary(h: ScoredHypothesis) -> dict[str, Any]:
    return {
        "id": h.id,
        "label": h.label,
        "text": h.text,
        "support_count": h.support_count,
        "attack_count": h.attack_count,
        "supporting": _sorted_pieces(h.pieces, "support"),
        "opposing": _sorted_pieces(h.pieces, "attack"),
        "themes": _theme_contributions(h.pieces),
    }


def _contested_handles(hypotheses: list[ScoredHypothesis], table: HandleTable) -> list[str]:
    if len(hypotheses) < 2:
        return []
    handles: list[str] = []
    for component_id in hypotheses[0].stances:
        stances = {h.stances[component_id].stance for h in hypotheses if component_id in h.stances}
        if Stance.SUPPORT in stances and Stance.ATTACK in stances:
            tag = table.tag_for_component(uuid.UUID(component_id))
            if tag:
                handles.append(tag)
    return handles


def _ungrounded(h: ScoredHypothesis) -> bool:
    return h.support_count == 0 and h.attack_count == 0


def _tally(h: ScoredHypothesis) -> str:
    return f"+{h.support_count} / -{h.attack_count}"


def _pool_composition(components: list[ComponentHit]) -> str:
    counts: dict[str, int] = {}
    for component in components:
        counts[component.component_type] = counts.get(component.component_type, 0) + 1
    return ", ".join(f"{counts[kind]} {kind}" for kind in _EVIDENCE_TYPES if kind in counts)


def _evidence_context(h: ScoredHypothesis) -> str:
    lines = [
        "=== Hypothesis grounding (evidence tally) ===",
        f'H: "{h.text}"',
        f"Evidence tally: {_tally(h)}  "
        f"(supporting={h.support_count}, opposing={h.attack_count}, neutral={h.neutral_count})",
    ]
    if _ungrounded(h):
        lines.append(
            "No candidate bore on this hypothesis - it is ungrounded, not refuted; "
            "do not describe the support as zero or low."
        )
    for p in _sorted_pieces(h.pieces, "support") + _sorted_pieces(h.pieces, "attack"):
        lines.append(f"{p['stance']} {p['handle']} ({p['component_type']}): {p['text'][:120]}")
    return "\n".join(lines)


def _grounded_ranking(hypotheses: list[ScoredHypothesis]) -> list[ScoredHypothesis]:
    return sorted(
        (h for h in hypotheses if not _ungrounded(h)),
        key=lambda h: h.margin,
        reverse=True,
    )


def _verdict_line(hypotheses: list[ScoredHypothesis]) -> str:
    bearing = _grounded_ranking(hypotheses)
    if not bearing:
        return (
            "VERDICT: no claim is grounded - no retrieved evidence bore on any of them. "
            "They are not refuted. Do not name a leading claim."
        )
    leaders = [h for h in bearing if h.margin > 0]
    if not leaders:
        return (
            "VERDICT: no claim is net-supported - every grounded claim draws at least as "
            "much opposing as supporting evidence. Do not name a leading claim."
        )
    leader = leaders[0]
    if len(leaders) == 1:
        return (
            f"VERDICT: {leader.label} is the only net-supported claim ({_tally(leader)}). "
            f"Name {leader.label} and no other claim as the supported one."
        )
    tied = [h.label for h in leaders if h.margin == leader.margin]
    if len(tied) > 1:
        return (
            f"VERDICT: {' and '.join(tied)} are tied on the evidence tally "
            f"({_tally(leader)}). Do not name a single leader; report the tie."
        )
    return (
        f"VERDICT: {leader.label} leads on the evidence tally - {_tally(leader)} versus "
        f"{_tally(leaders[1])} for {leaders[1].label}. Name {leader.label}, and no other "
        f"claim, as the strongest."
    )


def _weigh_context(hypotheses: list[ScoredHypothesis], table: HandleTable) -> str:
    lines = [
        "=== Competing claims, weighed over one shared evidence pool (evidence tally) ===",
        "Each claim has a fixed label (C1, C2, ...) shown on the analyst's card. "
        "Refer to claims only by these labels. Claims are listed below in card order, "
        "NOT in rank order.",
    ]
    for h in hypotheses:
        if _ungrounded(h):
            lines.append(
                f'{h.label}: "{h.text[:140]}" — ungrounded: no evidence bore on it, '
                "so it has no tally and is NOT refuted"
            )
            continue
        lines.append(
            f'{h.label}: "{h.text[:140]}" — tally {_tally(h)} '
            f"(supporting={h.support_count}, opposing={h.attack_count})"
        )

    ranked = _grounded_ranking(hypotheses)
    if ranked:
        order = ", ".join(f"{h.label} ({_tally(h)})" for h in ranked)
        lines.append(f"RANKING, strongest first: {order}")
    ungrounded = [h.label for h in hypotheses if _ungrounded(h)]
    if ungrounded:
        lines.append(f"Unranked because no evidence bore on them: {', '.join(ungrounded)}")
    lines.append(_verdict_line(hypotheses))

    contested = _contested_handles(hypotheses, table)
    if contested:
        lines.append(f"Contested evidence (bears oppositely across claims): {', '.join(contested)}")
    return "\n".join(lines)


async def run_hypothesis_operation(
    operation: OperationType,
    authored: list[AuthoredClaimInput],
    ctx: OperationContext,
    provider: LLMProvider,
) -> OperationOutcome:
    authored = [a for a in authored if a.text.strip()]
    if operation == OperationType.EVIDENCE:
        authored = authored[:1]

    outcome = OperationOutcome(handles=HandleTable())
    if not authored:
        outcome.reasoning.append("No hypothesis was provided to ground.")
        return outcome

    arguments, components = await _retrieve_evidence([a.text for a in authored], ctx)
    if not components:
        outcome.reasoning.append("No related evidence was found in the corpus.")
        return outcome

    table = build_handle_table(arguments)
    themes = _theme_by_argument(ctx)
    organization = _organization_block(arguments, ctx)
    candidates = _tagged_candidates(components, themes)

    judgment_sets = await asyncio.gather(
        *[classify_stances(a.text, candidates, provider, organization) for a in authored]
    )
    scored = [
        _score_hypothesis(a, f"C{index}", components, judgments, table, themes)
        for index, (a, judgments) in enumerate(zip(authored, judgment_sets), start=1)
    ]

    outcome.handles = table
    outcome.argument_ids = table.argument_ids()
    grouped_in_pool = sum(1 for arg in arguments if arg.id in themes)
    outcome.reasoning.append(
        f"Retrieved {len(components)} evidence component{'s' if len(components) != 1 else ''} "
        f"({_pool_composition(components)}) from {len(arguments)} "
        f"argument{'s' if len(arguments) != 1 else ''}"
    )
    if organization:
        theme_count = len(organization.splitlines())
        outcome.reasoning.append(
            f"Pulled in {grouped_in_pool} argument{'s' if grouped_in_pool != 1 else ''} from "
            f"{theme_count} analyst theme{'s' if theme_count != 1 else ''} and tagged every "
            "candidate with its theme before judging stance"
        )
    outcome.reasoning.append(
        f"Classified evidential stance against {len(authored)} "
        f"hypothes{'es' if len(authored) != 1 else 'is'}"
    )
    outcome.reasoning.append("Tallied supporting and opposing evidence for each claim")

    if operation == OperationType.EVIDENCE:
        h = scored[0]
        if _ungrounded(h):
            outcome.reasoning.append(
                "No candidate bore on the claim - the verdict is ungrounded, not zero"
            )
        theme_rows = _theme_contributions(h.pieces)
        outcome.payload = {
            "type": "evidence",
            "hypothesis": {"id": h.id, "text": h.text},
            "support_count": h.support_count,
            "attack_count": h.attack_count,
            "supporting": _sorted_pieces(h.pieces, "support"),
            "opposing": _sorted_pieces(h.pieces, "attack"),
            "evidence_pool_size": len(components),
            "themes": theme_rows,
        }
        context = [_evidence_context(h), *_theme_context(theme_rows, "supporting", "opposing")]
        outcome.results_context = "\n".join(context)
    else:
        theme_rows = _theme_contributions(scored[0].pieces) if scored else []
        outcome.payload = {
            "type": "weigh",
            "hypotheses": [_hypothesis_summary(h) for h in scored],
            "evidence_pool_size": len(components),
            "themes": [
                {"label": row["label"], "argument_count": row["argument_count"]}
                for row in theme_rows
            ],
        }
        outcome.results_context = _weigh_context(scored, table)

    return outcome


def _impact_pieces(
    components: list[ComponentHit],
    judgments: list[StanceJudgment],
    table: HandleTable,
    themes: dict[uuid.UUID, str] | None = None,
) -> list[dict[str, Any]]:
    return [
        _piece(component, judg, table, themes) for component, judg in zip(components, judgments)
    ]


def _impact_context(note_text: str, pieces: list[dict[str, Any]]) -> str:
    strengthens = _sorted_pieces(pieces, "support")
    weakens = _sorted_pieces(pieces, "attack")
    lines = [
        "=== Evidence impact analysis ===",
        f'NEW EVIDENCE: "{note_text}"',
        f"Bears on {len(strengthens) + len(weakens)} corpus claim(s): "
        f"strengthens {len(strengthens)}, weakens {len(weakens)}.",
    ]
    for p in strengthens + weakens:
        verb = "strengthens" if p["stance"] == "support" else "weakens"
        lines.append(f"{verb} {p['handle']} ({p['component_type']}): {p['text'][:120]}")
    return "\n".join(lines)


async def run_impact_operation(
    authored: list[AuthoredClaimInput],
    ctx: OperationContext,
    provider: LLMProvider,
) -> OperationOutcome:
    notes = [a for a in authored if a.text.strip()][:1]

    outcome = OperationOutcome(handles=HandleTable())
    if not notes:
        outcome.reasoning.append("No evidence note was provided to trace.")
        return outcome
    note = notes[0]

    arguments, components = await _retrieve_evidence([note.text], ctx)
    if not components:
        outcome.reasoning.append("No related claims were found in the corpus.")
        return outcome

    table = build_handle_table(arguments)
    themes = _theme_by_argument(ctx)
    organization = _organization_block(arguments, ctx)
    judgments = await classify_impacts(
        note.text, _tagged_candidates(components, themes), provider, organization
    )
    pieces = _impact_pieces(components, judgments, table, themes)
    bearing = [p for p in pieces if p["stance"] != "neutral"]
    theme_rows = _theme_contributions(pieces, "strengthens", "weakens")

    outcome.handles = table
    outcome.argument_ids = [uuid.UUID(p["argument_id"]) for p in bearing] or table.argument_ids()
    outcome.reasoning.append(
        f"Retrieved {len(components)} candidate component{'s' if len(components) != 1 else ''} "
        f"({_pool_composition(components)}) near the new evidence"
    )
    if organization:
        grouped_in_pool = sum(1 for arg in arguments if arg.id in themes)
        outcome.reasoning.append(
            f"Pulled in {grouped_in_pool} claim{'s' if grouped_in_pool != 1 else ''} from your "
            f"theme{'s' if len(theme_rows) != 1 else ''} and tagged every candidate with its theme"
        )
    outcome.reasoning.append("Classified how the evidence bears on each claim")
    outcome.payload = {
        "type": "impact",
        "note": {"id": note.id, "text": note.text},
        "strengthens": _sorted_pieces(pieces, "support"),
        "weakens": _sorted_pieces(pieces, "attack"),
        "evidence_pool_size": len(components),
        "themes": theme_rows,
    }
    context = [
        _impact_context(note.text, pieces),
        *_theme_context(theme_rows, "strengthens", "weakens"),
    ]
    outcome.results_context = "\n".join(context)
    return outcome


def reweigh(request: ReweighRequest) -> ReweighResponse:
    results: list[ReweighHypothesisResult] = []
    for hyp in request.hypotheses:
        support_count = attack_count = 0
        for ev in request.evidence:
            stance = ev.stances.get(hyp.id)
            if stance is None:
                continue
            if stance.stance == "support":
                support_count += 1
            elif stance.stance == "attack":
                attack_count += 1
        results.append(
            ReweighHypothesisResult(
                id=hyp.id,
                support_count=support_count,
                attack_count=attack_count,
            )
        )

    ranking = [
        r.id for r in sorted(results, key=lambda x: x.support_count - x.attack_count, reverse=True)
    ]
    return ReweighResponse(hypotheses=results, ranking=ranking)
