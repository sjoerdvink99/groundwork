from typing import Any
from uuid import UUID

from groundwork.agents.context import OperationContext
from groundwork.agents.handles import HandleTable, build_handle_table, load_arguments
from groundwork.agents.operations.counters import adversarial_counters, counter_rows
from groundwork.agents.operations.structure import (
    compute_gaps,
    gap_section,
    structural_robustness,
)
from groundwork.agents.outcome import OperationOutcome
from groundwork.agents.reporting import plural

_WEAKNESS_ORDER = {
    "unaddressed_rebuttal": 0,
    "missing_warrant": 1,
    "linchpin": 2,
    "missing_backing": 3,
    "counter": 4,
}


def _weakness_items(
    gaps: list[dict[str, Any]],
    robustness: list[dict[str, Any]],
    counters: list[dict[str, Any]],
    table: HandleTable,
) -> list[dict[str, Any]]:
    gap_title = {
        "unaddressed_rebuttal": "Unaddressed rebuttal",
        "missing_warrant": "Missing warrant",
        "missing_backing": "Missing backing",
    }
    items: list[dict[str, Any]] = []

    for g in gaps:
        arg_id = g["argument_id"]
        items.append(
            {
                "kind": "gap",
                "gap_type": g["gap_type"],
                "handle": table.tag_for(UUID(arg_id)) or "",
                "argument_id": arg_id,
                "title": gap_title.get(g["gap_type"], "Structural gap"),
                "detail": g["description"],
                "rank": _WEAKNESS_ORDER.get(g["gap_type"], 3),
            }
        )

    for r in robustness:
        if r["robustness"] == "supported":
            continue
        crit = r["load_bearing"][0] if r["load_bearing"] else None
        items.append(
            {
                "kind": "linchpin",
                "handle": table.tag_for(UUID(r["argument_id"])) or "",
                "argument_id": r["argument_id"],
                "component_type": crit["type"] if crit else None,
                "title": "Fragile argument",
                "detail": crit["reason"] if crit else "Depends on a single component.",
                "robustness": r["robustness"],
                "rank": _WEAKNESS_ORDER["linchpin"],
            }
        )

    for c in counters:
        items.append(
            {
                "kind": "counter",
                "handle": c["handle"],
                "counter_argument_id": c["argument_id"],
                "title": "Corpus counter-evidence",
                "detail": c["claim_text"][:200],
                "rank": _WEAKNESS_ORDER["counter"],
            }
        )

    items.sort(key=lambda it: it["rank"])
    return items


def _stability_section(results: list[dict[str, Any]], table: HandleTable) -> str:
    lines = ["=== Structural robustness ==="]
    for r in results:
        tag = table.tag_for(UUID(r["argument_id"])) or r["argument_id"][:8]
        reasons = "; ".join(item["reason"] for item in r["load_bearing"]) or "none"
        lines.append(f"{tag}: {r['robustness']} — load-bearing: {reasons}")
    return "\n".join(lines)


def _weakness_section(items: list[dict[str, Any]]) -> str:
    lines = ["=== Vulnerabilities (ranked) ==="]
    if not items:
        lines.append("No structural, robustness, or counter-evidence weaknesses detected.")
    for it in items:
        lines.append(f"{it['handle']} [{it['kind']}] {it['title']} — {it['detail'][:120]}")
    return "\n".join(lines)


async def run_gap(ctx: OperationContext) -> OperationOutcome:
    arguments = await load_arguments(ctx.selected_argument_ids, ctx.session)
    table = build_handle_table(arguments)
    items = await compute_gaps(table.argument_ids(), ctx.session)
    ctx.reporter.step(f"Checked {plural(len(arguments), 'argument')} for structural gaps")
    return OperationOutcome(
        handles=table,
        payload={"type": "gap", "items": items},
        results_context=gap_section(items, table),
    )


async def run_stability(ctx: OperationContext) -> OperationOutcome:
    arguments = await load_arguments(ctx.selected_argument_ids, ctx.session)
    table = build_handle_table(arguments)
    results = structural_robustness(arguments)
    ctx.reporter.step(f"Checked what {plural(len(arguments), 'argument')} depends on")
    return OperationOutcome(
        handles=table,
        payload={"type": "stability", "results": results},
        results_context=_stability_section(results, table),
    )


async def run_weakness(ctx: OperationContext) -> OperationOutcome:
    arguments = await load_arguments(ctx.selected_argument_ids, ctx.session)
    gaps = await compute_gaps([argument.id for argument in arguments], ctx.session)
    ctx.reporter.step(f"Checked {plural(len(arguments), 'argument')} for gaps and fragile parts")
    counters = await adversarial_counters(arguments, ctx)
    ctx.reporter.step(f"Searched the corpus for counter-evidence and found {len(counters)}")
    table = build_handle_table(arguments + counters)
    items = _weakness_items(
        gaps, structural_robustness(arguments), counter_rows(counters, table), table
    )
    return OperationOutcome(
        handles=table,
        payload={"type": "weakness", "items": items},
        results_context=_weakness_section(items),
    )
