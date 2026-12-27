from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.agents.context import OperationContext
from groundwork.agents.handles import HandleTable, build_handle_table, load_arguments
from groundwork.agents.operations.structure import compute_warrant_pairs, structural_robustness
from groundwork.agents.outcome import OperationOutcome
from groundwork.agents.reporting import plural
from groundwork.repositories.models import ArgumentModel, TopicClusterModel


async def cluster_labels(arguments: list[ArgumentModel], session: AsyncSession) -> dict[UUID, str]:
    ids = {
        arg.claims[0].topic_cluster_id
        for arg in arguments
        if arg.claims and arg.claims[0].topic_cluster_id
    }
    if not ids:
        return {}
    rows = (
        (await session.execute(select(TopicClusterModel).where(TopicClusterModel.id.in_(ids))))
        .scalars()
        .all()
    )
    return {t.id: t.label for t in rows}


def compute_summary(
    arguments: list[ArgumentModel],
    table: HandleTable,
    labels: dict[UUID, str],
) -> list[dict[str, Any]]:
    themes: dict[str, list[dict[str, Any]]] = {}
    for arg in arguments:
        if not arg.claims:
            continue
        claim = arg.claims[0]
        theme = (
            (labels.get(claim.topic_cluster_id) if claim.topic_cluster_id else None)
            or claim.claim_type
            or "claim"
        )
        themes.setdefault(theme, []).append(
            {
                "handle": table.tag_for(arg.id) or "",
                "argument_id": str(arg.id),
                "text": claim.text,
                "grounds_count": len(arg.grounds),
                "has_warrant": bool(arg.warrants),
                "backed": len(arg.backings) > 0,
            }
        )
    ordered = sorted(themes.items(), key=lambda kv: len(kv[1]), reverse=True)
    return [{"label": label, "claims": claims} for label, claims in ordered]


async def compute_convergences(
    ids: list[UUID], session: AsyncSession, table: HandleTable
) -> list[dict[str, Any]]:
    pairs = await compute_warrant_pairs(ids, session)
    convergences: list[dict[str, Any]] = []
    for p in pairs:
        if p["similarity"] < 0.5:
            continue
        handle_a = table.tag_for(UUID(p["argument_id_a"]))
        handle_b = table.tag_for(UUID(p["argument_id_b"]))
        if handle_a and handle_b:
            convergences.append(
                {"handle_a": handle_a, "handle_b": handle_b, "similarity": p["similarity"]}
            )
    return convergences[:6]


def _summary_section(themes: list[dict[str, Any]], convergences: list[dict[str, Any]]) -> str:
    lines = ["=== Themes ==="]
    for theme in themes:
        lines.append(f"{theme['label']} ({len(theme['claims'])}):")
        for c in theme["claims"]:
            support = f"{c['grounds_count']} grounds" + (", backed" if c["backed"] else "")
            lines.append(f"  {c['handle']}: {c['text'][:120]} — {support}")
    if convergences:
        lines.append("=== Shared reasoning (warrant alignment) ===")
        for c in convergences:
            lines.append(f"{c['handle_a']} ↔ {c['handle_b']}: shared warrant")
    return "\n".join(lines)


def compute_trace(
    arguments: list[ArgumentModel], robustness: dict[str, dict[str, Any]]
) -> list[dict[str, Any]]:
    chains: list[dict[str, Any]] = []
    for arg in arguments:
        if not arg.claims:
            continue
        claim = arg.claims[0]
        warrant = arg.warrants[0] if arg.warrants else None
        load_bearing = robustness.get(str(arg.id), {}).get("load_bearing", [])
        roles = [
            role
            for role, present in (
                ("grounds", bool(arg.grounds)),
                ("warrant", warrant is not None),
                ("backing", len(arg.backings) > 0),
                ("qualifier", bool(arg.qualifiers)),
            )
            if present
        ]
        chains.append(
            {
                "argument_id": str(arg.id),
                "claim_text": claim.text,
                "warrant_text": warrant.text if warrant else "",
                "warrant_type": warrant.warrant_type if warrant else None,
                "has_backing": len(arg.backings) > 0,
                "roles": roles,
                "linchpin_type": load_bearing[0]["type"] if load_bearing else None,
            }
        )
    return chains


def _trace_section(chains: list[dict[str, Any]], table: HandleTable) -> str:
    lines = ["=== Inference chains ==="]
    for c in chains:
        tag = table.tag_for(UUID(c["argument_id"])) or c["argument_id"][:8]
        lines.append(
            f"{tag}: grounds → warrant ({c['warrant_type'] or 'unstated'}) → claim; "
            f"backing={'yes' if c['has_backing'] else 'no'}; "
            f"roles: {', '.join(c['roles'])}; "
            f"linchpin={c['linchpin_type'] or 'none'}"
        )
    return "\n".join(lines)


def _compare_profiles(
    arguments: list[ArgumentModel],
    table: HandleTable,
    robustness_by_arg: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    profiles: list[dict[str, Any]] = []
    for arg in arguments:
        if not arg.claims:
            continue
        claim = arg.claims[0]
        aid = str(arg.id)
        robustness = robustness_by_arg.get(aid, {})
        load_bearing = robustness.get("load_bearing", [])
        profiles.append(
            {
                "argument_id": aid,
                "handle": table.tag_for(arg.id) or "",
                "claim_text": claim.text,
                "claim_type": str(claim.claim_type) if claim.claim_type else None,
                "grounds_count": len(arg.grounds),
                "warrant_count": len(arg.warrants),
                "backing_count": len(arg.backings),
                "qualifier_count": len(arg.qualifiers),
                "rebuttal_count": len(arg.rebuttals),
                "roles_present": sum(
                    [
                        bool(arg.grounds),
                        bool(arg.warrants),
                        len(arg.backings) > 0,
                        bool(arg.qualifiers),
                    ]
                ),
                "robustness": robustness.get("robustness"),
                "most_critical_type": load_bearing[0]["type"] if load_bearing else None,
            }
        )
    return profiles


def _compare_section(
    profiles: list[dict[str, Any]], pairs: list[dict[str, Any]], table: HandleTable
) -> str:
    lines = ["=== Argument comparison ==="]
    for p in profiles:
        handle = p["handle"] or p["argument_id"][:8]
        lines.append(
            f"{handle}: {p['claim_text'][:100]} — {p['roles_present']} of 4 roles, "
            f"{p['robustness'] or 'n/a'}, {p['grounds_count']} grounds, "
            f"warrant={'yes' if p['warrant_count'] else 'no'}, "
            f"backed={'yes' if p['backing_count'] else 'no'}, "
            f"rebuttals={p['rebuttal_count']}"
        )
    lines.append("=== Shared reasoning (warrant alignment) ===")
    if not pairs:
        lines.append("No shared warrants between the selected arguments.")
    for p in pairs:
        ta = table.tag_for(UUID(p["argument_id_a"])) or p["argument_id_a"][:8]
        tb = table.tag_for(UUID(p["argument_id_b"])) or p["argument_id_b"][:8]
        lines.append(f"{ta} ↔ {tb}: shared warrant")
    return "\n".join(lines)


async def run_summarize(ctx: OperationContext) -> OperationOutcome:
    arguments = await load_arguments(ctx.selected_argument_ids, ctx.session)
    table = build_handle_table(arguments)
    themes = compute_summary(arguments, table, await cluster_labels(arguments, ctx.session))
    convergences = await compute_convergences(table.argument_ids(), ctx.session, table)
    ctx.reporter.step(
        f"Grouped {plural(len(arguments), 'argument')} into {plural(len(themes), 'topic')}"
    )
    return OperationOutcome(
        handles=table,
        payload={
            "type": "summarize",
            "themes": themes,
            "convergences": convergences,
            "argument_count": len(arguments),
        },
        results_context=_summary_section(themes, convergences),
    )


async def run_trace(ctx: OperationContext) -> OperationOutcome:
    arguments = await load_arguments(ctx.selected_argument_ids, ctx.session)
    table = build_handle_table(arguments)
    robustness = {r["argument_id"]: r for r in structural_robustness(arguments)}
    chains = compute_trace(arguments, robustness)
    ctx.reporter.step(f"Followed the inference in {plural(len(arguments), 'argument')}")
    return OperationOutcome(
        handles=table,
        payload={"type": "trace", "chains": chains},
        results_context=_trace_section(chains, table),
    )


async def run_compare(ctx: OperationContext) -> OperationOutcome:
    arguments = await load_arguments(ctx.selected_argument_ids, ctx.session)
    table = build_handle_table(arguments)
    pairs = await compute_warrant_pairs(table.argument_ids(), ctx.session)
    robustness = {r["argument_id"]: r for r in structural_robustness(arguments)}
    profiles = _compare_profiles(arguments, table, robustness)
    ctx.reporter.step(f"Compared the structure of {plural(len(arguments), 'argument')}")
    return OperationOutcome(
        handles=table,
        payload={"type": "compare", "arguments": profiles, "pairs": pairs},
        results_context=_compare_section(profiles, pairs, table),
    )
