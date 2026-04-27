import re
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from groundwork.agents.context import OperationContext
from groundwork.repositories.models import ArgumentModel

_PREVIEW_CHARS = 240
_HANDLE_RE = re.compile(r"\[(A\d+(?:\.[A-Za-z]+\d*)?)\]")


@dataclass(frozen=True)
class Handle:
    handle: str
    number: int
    argument_id: UUID
    component_id: UUID | None
    component_type: str
    text_preview: str


@dataclass
class HandleTable:
    handles: dict[str, Handle] = field(default_factory=dict)
    argument_order: list[UUID] = field(default_factory=list)
    context_text: str = ""

    def argument_ids(self) -> list[UUID]:
        return list(self.argument_order)

    def tag_for(self, argument_id: UUID) -> str | None:
        for index, aid in enumerate(self.argument_order, start=1):
            if aid == argument_id:
                return f"A{index}"
        return None

    def tag_for_component(self, component_id: UUID) -> str | None:
        for handle in self.handles.values():
            if handle.component_id == component_id:
                return handle.handle
        return None

    def to_payload(self) -> list[dict[str, Any]]:
        return [
            {
                "handle": h.handle,
                "number": h.number,
                "argument_id": str(h.argument_id),
                "component_id": str(h.component_id) if h.component_id else None,
                "component_type": h.component_type,
                "text_preview": h.text_preview,
            }
            for h in self.handles.values()
        ]


def argument_text(argument: ArgumentModel) -> str:
    if argument.claims:
        return argument.claims[0].text
    return argument.segment.text if argument.segment else ""


def _preview(text: str) -> str:
    cleaned = " ".join(text.split())
    return cleaned[:_PREVIEW_CHARS]


async def load_arguments(ids: list[UUID], ctx: OperationContext) -> list[ArgumentModel]:
    if not ids:
        return []
    result = await ctx.session.execute(
        select(ArgumentModel)
        .where(ArgumentModel.id.in_(ids))
        .options(
            selectinload(ArgumentModel.claims),
            selectinload(ArgumentModel.grounds),
            selectinload(ArgumentModel.warrants),
            selectinload(ArgumentModel.backings),
            selectinload(ArgumentModel.rebuttals),
            selectinload(ArgumentModel.qualifiers),
            selectinload(ArgumentModel.segment),
        )
    )
    by_id = {a.id: a for a in result.scalars().unique().all()}
    return [by_id[i] for i in ids if i in by_id]


def build_handle_table(arguments: list[ArgumentModel]) -> HandleTable:
    table = HandleTable()
    for index, arg in enumerate(arguments, start=1):
        tag = f"A{index}"
        table.argument_order.append(arg.id)
        lines = [f"[{tag} — argument]"]

        def register(handle: str, component_id: UUID, component_type: str, text: str) -> str:
            table.handles[handle] = Handle(
                handle=handle,
                number=index,
                argument_id=arg.id,
                component_id=component_id,
                component_type=component_type,
                text_preview=_preview(text),
            )
            return handle

        table.handles[tag] = Handle(
            handle=tag,
            number=index,
            argument_id=arg.id,
            component_id=None,
            component_type="argument",
            text_preview=_preview(argument_text(arg)),
        )

        for ci, c in enumerate(arg.claims, start=1):
            h = register(f"{tag}.C{ci}" if ci > 1 else f"{tag}.C", c.id, "claim", c.text)
            lines.append(f"{h} claim ({c.claim_type}): {_preview(c.text)}")
        for qi, q in enumerate(arg.qualifiers, start=1):
            h = register(f"{tag}.Q{qi}" if qi > 1 else f"{tag}.Q", q.id, "qualifier", q.text)
            lines.append(f"{h} qualifier ({q.strength}): {_preview(q.text)}")
        for gi, g in enumerate(arg.grounds, start=1):
            h = register(f"{tag}.G{gi}", g.id, "grounds", g.text)
            lines.append(f"{h} grounds ({g.grounds_type}): {_preview(g.text)}")
        for wi, w in enumerate(arg.warrants, start=1):
            h = register(f"{tag}.W{wi}" if wi > 1 else f"{tag}.W", w.id, "warrant", w.text)
            lines.append(f"{h} warrant ({w.warrant_type}): {_preview(w.text)}")
        for bi, b in enumerate(arg.backings, start=1):
            h = register(f"{tag}.B{bi}", b.id, "backing", b.text)
            lines.append(f"{h} backing: {_preview(b.text)}")
        for ri, r in enumerate(arg.rebuttals, start=1):
            h = register(f"{tag}.R{ri}", r.id, "rebuttal", r.text)
            lines.append(
                f"{h} rebuttal ({r.rebuttal_type}, addressed={r.addressed}): {_preview(r.text)}"
            )

        table.context_text += "\n".join(lines) + "\n\n"

    table.context_text = table.context_text.strip()
    return table


def validate_handles(text: str, table: HandleTable) -> list[Handle]:
    seen: set[str] = set()
    cited: list[Handle] = []
    for match in _HANDLE_RE.finditer(text):
        handle = match.group(1).upper()
        if handle in table.handles and handle not in seen:
            seen.add(handle)
            cited.append(table.handles[handle])
    return cited
