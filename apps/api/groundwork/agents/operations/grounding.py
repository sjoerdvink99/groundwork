import uuid
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

from groundwork_shared.enums import Stance

from groundwork.agents.context import AuthoredClaimInput, OperationContext
from groundwork.agents.handles import HandleTable, build_handle_table
from groundwork.agents.operations.retrieval import pool_composition, retrieve_evidence
from groundwork.agents.operations.themes import (
    organization_block,
    tagged_candidates,
    theme_by_argument,
    theme_context,
    theme_contributions,
)
from groundwork.agents.outcome import OperationOutcome
from groundwork.agents.reporting import plural
from groundwork.agents.stance import (
    StanceJudgment,
    StanceTask,
    claim_task,
    impact_task,
    judge_stances,
)
from groundwork.domain.search import ComponentHit

_TEXT_PREVIEW = 240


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


def _judged_pieces(
    components: list[ComponentHit],
    judgments: Sequence[StanceJudgment | None],
    table: HandleTable,
    themes: dict[uuid.UUID, str] | None = None,
) -> list[dict[str, Any]]:
    return [
        _piece(component, judgment, table, themes)
        for component, judgment in zip(components, judgments, strict=True)
        if judgment is not None
    ]


def _score_hypothesis(
    authored: AuthoredClaimInput,
    label: str,
    components: list[ComponentHit],
    judgments: Sequence[StanceJudgment | None],
    table: HandleTable,
    themes: dict[uuid.UUID, str] | None = None,
) -> ScoredHypothesis:
    pieces = _judged_pieces(components, judgments, table, themes)
    counts = Counter(piece["stance"] for piece in pieces)
    return ScoredHypothesis(
        id=authored.id,
        label=label,
        text=authored.text,
        pieces=pieces,
        support_count=counts[Stance.SUPPORT],
        attack_count=counts[Stance.ATTACK],
        neutral_count=counts[Stance.NEUTRAL],
        stances={
            str(component.component_id): judgment
            for component, judgment in zip(components, judgments, strict=True)
            if judgment is not None
        },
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
        "supporting": _sorted_pieces(h.pieces, "support"),
        "opposing": _sorted_pieces(h.pieces, "attack"),
        "themes": theme_contributions(h.pieces),
    }


def _contested_handles(hypotheses: list[ScoredHypothesis], table: HandleTable) -> list[str]:
    if len(hypotheses) < 2:
        return []
    handles: list[str] = []
    component_ids = dict.fromkeys(cid for h in hypotheses for cid in h.stances)
    for component_id in component_ids:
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


def _evidence_context(h: ScoredHypothesis) -> str:
    lines = [
        "=== Claim under test (evidence tally) ===",
        f'Claim: "{h.text}"',
        f"Evidence tally: {_tally(h)}  "
        f"(supporting={h.support_count}, opposing={h.attack_count}, neutral={h.neutral_count})",
    ]
    if _ungrounded(h):
        lines.append(
            "No candidate bore on this claim - it is ungrounded, not refuted; "
            "do not describe the support as zero or low."
        )
    for p in _sorted_pieces(h.pieces, "support") + _sorted_pieces(h.pieces, "attack"):
        lines.append(f"{p['stance']} {p['handle']} ({p['component_type']}): {p['text']}")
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


def _judged_evidence(hypotheses: list[ScoredHypothesis]) -> list[str]:
    described: dict[str, str] = {}
    stances: dict[str, list[str]] = {}
    for hypothesis in hypotheses:
        for piece in hypothesis.pieces:
            if piece["stance"] == Stance.NEUTRAL:
                continue
            handle = piece["handle"]
            described[handle] = f"{handle} ({piece['component_type']}): {piece['text']}"
            stances.setdefault(handle, []).append(f"{hypothesis.label} {piece['stance']}")
    if not described:
        return []
    return [
        "Judged evidence:",
        *(f"{text} [{', '.join(stances[handle])}]" for handle, text in described.items()),
    ]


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

    lines.extend(_judged_evidence(hypotheses))
    contested = _contested_handles(hypotheses, table)
    if contested:
        lines.append(f"Contested evidence (bears oppositely across claims): {', '.join(contested)}")
    return "\n".join(lines)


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
        lines.append(f"{verb} {p['handle']} ({p['component_type']}): {p['text']}")
    return "\n".join(lines)


@dataclass(frozen=True)
class EvidencePool:
    components: list[ComponentHit]
    table: HandleTable
    themes: dict[uuid.UUID, str]
    organization: str | None


async def _gather_pool(texts: list[str], ctx: OperationContext) -> EvidencePool | None:
    arguments, components = await retrieve_evidence(texts, ctx)
    if not components:
        ctx.reporter.step("Found nothing related in the corpus")
        return None
    ctx.reporter.step(
        f"Found {plural(len(components), 'component')} to judge ({pool_composition(components)}) "
        f"in {plural(len(arguments), 'argument')}"
    )
    themes = theme_by_argument(ctx)
    organization = organization_block(arguments, ctx)
    if organization:
        ctx.reporter.step(
            f"Included {plural(len(organization.splitlines()), 'theme')} of yours in the search"
        )
    return EvidencePool(components, build_handle_table(arguments), themes, organization)


async def _judge(
    tasks: list[StanceTask], pool: EvidencePool, ctx: OperationContext
) -> list[list[StanceJudgment | None]]:
    total = len(pool.components) * len(tasks)
    judged = 0

    def on_judged(count: int) -> None:
        nonlocal judged
        judged += count
        ctx.reporter.progress(judged, total)

    ctx.reporter.progress(0, total)
    judgments = await judge_stances(
        tasks, tagged_candidates(pool.components, pool.themes), ctx.provider, on_judged
    )
    skipped = sum(judgment is None for row in judgments for judgment in row)
    ctx.reporter.step(f"Judged {plural(total - skipped, 'component')} for support or opposition")
    if skipped:
        ctx.reporter.step(f"The model skipped {skipped}, which are left out of the tally")
    return judgments


def _authored(ctx: OperationContext) -> list[AuthoredClaimInput]:
    return [claim for claim in ctx.authored_claims if claim.text.strip()]


async def _score_claims(
    claims: list[AuthoredClaimInput], pool: EvidencePool, ctx: OperationContext
) -> list[ScoredHypothesis]:
    judgments = await _judge([claim_task(c.text, pool.organization) for c in claims], pool, ctx)
    return [
        _score_hypothesis(claim, f"C{index}", pool.components, row, pool.table, pool.themes)
        for index, (claim, row) in enumerate(zip(claims, judgments, strict=True), start=1)
    ]


async def run_evidence(ctx: OperationContext) -> OperationOutcome:
    claims = _authored(ctx)[:1]
    pool = await _gather_pool([claim.text for claim in claims], ctx)
    if pool is None:
        return OperationOutcome(results_context="No evidence in the corpus bears on this claim.")

    [scored] = await _score_claims(claims, pool, ctx)
    themes = theme_contributions(scored.pieces)
    return OperationOutcome(
        handles=pool.table,
        payload={
            "type": "evidence",
            "hypothesis": {"id": scored.id, "text": scored.text},
            "supporting": _sorted_pieces(scored.pieces, "support"),
            "opposing": _sorted_pieces(scored.pieces, "attack"),
            "evidence_pool_size": len(pool.components),
            "themes": themes,
        },
        results_context="\n".join(
            [_evidence_context(scored), *theme_context(themes, "supporting", "opposing")]
        ),
        include_argument_text=False,
    )


async def run_weigh(ctx: OperationContext) -> OperationOutcome:
    claims = _authored(ctx)
    pool = await _gather_pool([claim.text for claim in claims], ctx)
    if pool is None:
        return OperationOutcome(results_context="No evidence in the corpus bears on these claims.")

    scored = await _score_claims(claims, pool, ctx)
    return OperationOutcome(
        handles=pool.table,
        payload={
            "type": "weigh",
            "hypotheses": [_hypothesis_summary(h) for h in scored],
            "evidence_pool_size": len(pool.components),
            "themes": [
                {"label": row["label"], "argument_count": row["argument_count"]}
                for row in theme_contributions(scored[0].pieces)
            ],
        },
        results_context=_weigh_context(scored, pool.table),
        include_argument_text=False,
    )


async def run_impact(ctx: OperationContext) -> OperationOutcome:
    notes = _authored(ctx)[:1]
    pool = await _gather_pool([note.text for note in notes], ctx)
    if pool is None:
        return OperationOutcome(
            results_context="Nothing in the corpus relates to this new evidence."
        )

    [note] = notes
    [judgments] = await _judge([impact_task(note.text, pool.organization)], pool, ctx)
    pieces = _judged_pieces(pool.components, judgments, pool.table, pool.themes)
    themes = theme_contributions(pieces, "strengthens", "weakens")
    return OperationOutcome(
        handles=pool.table,
        payload={
            "type": "impact",
            "note": {"id": note.id, "text": note.text},
            "strengthens": _sorted_pieces(pieces, "support"),
            "weakens": _sorted_pieces(pieces, "attack"),
            "evidence_pool_size": len(pool.components),
            "themes": themes,
        },
        results_context="\n".join(
            [
                _impact_context(note.text, pieces),
                *theme_context(themes, "strengthens", "weakens"),
            ]
        ),
        include_argument_text=False,
    )
