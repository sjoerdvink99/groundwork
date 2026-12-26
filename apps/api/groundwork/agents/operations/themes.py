import uuid
from typing import Any

from groundwork.agents.context import OperationContext
from groundwork.domain.search import ComponentHit
from groundwork.repositories.models import ArgumentModel


def theme_by_argument(ctx: OperationContext) -> dict[uuid.UUID, str]:
    themes: dict[uuid.UUID, str] = {}
    for group in ctx.semantic_groups:
        for argument_id in group.argument_ids:
            themes.setdefault(argument_id, group.label)
    return themes


def organization_block(arguments: list[ArgumentModel], ctx: OperationContext) -> str | None:
    if not ctx.semantic_groups:
        return None
    present = {arg.id for arg in arguments}
    lines: list[str] = []
    for group in ctx.semantic_groups:
        count = sum(1 for argument_id in group.argument_ids if argument_id in present)
        if count:
            lines.append(f'- "{group.label}" ({count} candidate{"s" if count != 1 else ""})')
    return "\n".join(lines) if lines else None


def tagged_candidates(components: list[ComponentHit], themes: dict[uuid.UUID, str]) -> list[str]:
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


def theme_contributions(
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


def theme_context(themes: list[dict[str, Any]], support_key: str, oppose_key: str) -> list[str]:
    if not themes:
        return []
    lines = ["Analyst themes represented in this evidence:"]
    for theme in themes:
        lines.append(
            f'- "{theme["label"]}": {theme["argument_count"]} candidate(s), '
            f"{theme[support_key]} {support_key}, {theme[oppose_key]} {oppose_key}"
        )
    return lines
