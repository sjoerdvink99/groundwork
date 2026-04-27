import logging
import re
from collections.abc import Sequence

from groundwork_shared.grammar import COMPONENT_KINDS, NodeKind

from groundwork.llm.provider import LLMProvider
from groundwork.llm.types import LlmMessage

logger = logging.getLogger(__name__)

_CONTEXT_LIMIT = 240
_DRAFT_LIMIT = 320

_KIND_GUIDE: dict[NodeKind, str] = {
    NodeKind.CLAIM: "A CLAIM is an assertion that evidence could support or contest.",
    NodeKind.GROUNDS: "GROUNDS are the specific evidence or observation an argument rests on.",
    NodeKind.WARRANT: (
        "A WARRANT is the general principle that licenses moving from the grounds to the claim."
    ),
    NodeKind.BACKING: "BACKING is what gives the warrant its authority.",
    NodeKind.QUALIFIER: (
        "A QUALIFIER states the strength of a claim or the conditions under which it holds."
    ),
    NodeKind.REBUTTAL: "A REBUTTAL states the circumstance under which the claim would not hold.",
    NodeKind.THEME: "A THEME names what a group of components is collectively about.",
}

_SYSTEM = (
    "You help an analyst phrase one component of a Toulmin argument. You are given the kind of "
    "component, the analyst's rough note, and any components already linked to it on their "
    "canvas. Rewrite the note as a single well-formed sentence of that kind. Stay inside what "
    "the note says: sharpen its wording, never invent findings, numbers, sources, or dates. "
    "Never hedge with confidence scores or percentages. Output that one sentence only: no "
    "preamble, no quotes, no bullets, no markdown, no label."
)

_LABEL = re.compile(rf"^({'|'.join(kind.value for kind in COMPONENT_KINDS)})\s*:\s*", re.IGNORECASE)


def clean_draft(raw: str) -> str:
    for line in raw.splitlines():
        text = line.strip().lstrip("-*•").strip()
        text = _LABEL.sub("", text).strip().strip("\"'“”").strip()
        if text:
            return text[:_DRAFT_LIMIT]
    return ""


def _user_turn(kind: NodeKind, seed: str, context: Sequence[tuple[NodeKind, str]]) -> str:
    linked = "\n".join(
        f"- {linked_kind.value}: {text.strip()[:_CONTEXT_LIMIT]}"
        for linked_kind, text in context
        if text.strip()
    )
    return "\n\n".join(
        part
        for part in (
            _KIND_GUIDE[kind],
            f"LINKED ON CANVAS:\n{linked}" if linked else "",
            f"THE ANALYST'S NOTE:\n{seed.strip()}",
            f"Write that note as one {kind.value} sentence:",
        )
        if part
    )


async def draft_component(
    kind: NodeKind,
    seed: str,
    context: Sequence[tuple[NodeKind, str]],
    provider: LLMProvider,
) -> str:
    messages = [
        LlmMessage(role="system", content=_SYSTEM),
        LlmMessage(role="user", content=_user_turn(kind, seed, context)),
    ]
    try:
        resp = await provider.complete_with_tools(messages, [], temperature=0.2, max_tokens=140)
    except Exception as exc:
        logger.warning("draft_failed kind=%s error=%s", kind.value, exc)
        return ""
    return clean_draft(resp.content)
