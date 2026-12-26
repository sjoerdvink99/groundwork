from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.agents.handles import HandleTable
from groundwork.repositories.models import (
    ArgumentModel,
    BackingModel,
    RebuttalModel,
    WarrantModel,
    WarrantSimilarityModel,
)

_ROBUSTNESS_RANK = {"exposed": 0, "thin": 1, "supported": 2}


async def compute_gaps(ids: list[UUID], session: AsyncSession) -> list[dict[str, Any]]:
    warrants = await session.execute(
        select(WarrantModel).where(WarrantModel.argument_id.in_(ids)).order_by(WarrantModel.id)
    )
    rebuttals = await session.execute(
        select(RebuttalModel)
        .where(RebuttalModel.argument_id.in_(ids), RebuttalModel.addressed == "no")
        .order_by(RebuttalModel.id)
    )
    backings = await session.execute(
        select(BackingModel.argument_id).where(BackingModel.argument_id.in_(ids))
    )
    warrant_rows = list(warrants.scalars().all())
    rebuttal_rows = list(rebuttals.scalars().all())

    warrant_argument_ids = {w.argument_id for w in warrant_rows}
    backed_argument_ids = set(backings.scalars().all())

    items: list[dict[str, Any]] = []
    for arg_id in ids:
        if arg_id not in warrant_argument_ids:
            items.append(
                {
                    "argument_id": str(arg_id),
                    "gap_type": "missing_warrant",
                    "description": "No warrant connects grounds to claim.",
                }
            )
    for w in warrant_rows:
        if w.argument_id not in backed_argument_ids:
            items.append(
                {
                    "argument_id": str(w.argument_id),
                    "gap_type": "missing_backing",
                    "description": f"Warrant '{w.text[:80]}' has no backing.",
                }
            )
    for r in rebuttal_rows:
        items.append(
            {
                "argument_id": str(r.argument_id),
                "gap_type": "unaddressed_rebuttal",
                "description": f"Unaddressed rebuttal: '{r.text[:80]}'.",
            }
        )
    return items


def structural_robustness(arguments: list[ArgumentModel]) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    for arg in arguments:
        if not arg.claims:
            continue
        grounds = len(arg.grounds)
        has_warrant = bool(arg.warrants)
        has_backing = len(arg.backings) > 0
        open_rebuttals = [r for r in arg.rebuttals if r.addressed != "yes"]

        load_bearing: list[dict[str, str]] = []
        if not has_warrant:
            load_bearing.append({"type": "warrant", "reason": "no warrant links grounds to claim"})
        if grounds == 0:
            load_bearing.append({"type": "grounds", "reason": "no grounds are offered"})
        elif grounds == 1:
            load_bearing.append({"type": "grounds", "reason": "rests on a single ground"})
        if has_warrant and not has_backing:
            load_bearing.append({"type": "backing", "reason": "the warrant has no backing"})
        for r in open_rebuttals:
            load_bearing.append(
                {"type": "rebuttal", "reason": f"unaddressed rebuttal: {r.text[:80]}"}
            )

        if not has_warrant or grounds == 0 or open_rebuttals:
            robustness = "exposed"
        elif load_bearing:
            robustness = "thin"
        else:
            robustness = "supported"

        results.append(
            {
                "argument_id": str(arg.id),
                "robustness": robustness,
                "load_bearing": load_bearing,
            }
        )
    results.sort(key=lambda r: _ROBUSTNESS_RANK[r["robustness"]])
    return results


async def compute_warrant_pairs(ids: list[UUID], session: AsyncSession) -> list[dict[str, Any]]:
    warrant_rows = list(
        (await session.execute(select(WarrantModel).where(WarrantModel.argument_id.in_(ids))))
        .scalars()
        .all()
    )
    warrant_to_arg = {w.id: w.argument_id for w in warrant_rows}
    warrant_ids = list(warrant_to_arg.keys())
    if not warrant_ids:
        return []

    sims = list(
        (
            await session.execute(
                select(WarrantSimilarityModel).where(
                    WarrantSimilarityModel.warrant_id_a.in_(warrant_ids),
                    WarrantSimilarityModel.warrant_id_b.in_(warrant_ids),
                )
            )
        )
        .scalars()
        .all()
    )
    pairs: list[dict[str, Any]] = []
    for s in sorted(sims, key=lambda x: x.similarity, reverse=True):
        arg_a = warrant_to_arg.get(s.warrant_id_a)
        arg_b = warrant_to_arg.get(s.warrant_id_b)
        if arg_a is None or arg_b is None or arg_a == arg_b:
            continue
        pairs.append(
            {
                "argument_id_a": str(arg_a),
                "argument_id_b": str(arg_b),
                "similarity": float(s.similarity),
            }
        )
    return pairs[:10]


def gap_section(items: list[dict[str, Any]], table: HandleTable) -> str:
    lines = ["=== Detected gaps ==="]
    if not items:
        lines.append("No structural gaps detected.")
    for it in items:
        tag = table.tag_for(UUID(it["argument_id"])) or it["argument_id"][:8]
        lines.append(f"{tag}: {it['gap_type']} — {it['description']}")
    return "\n".join(lines)
