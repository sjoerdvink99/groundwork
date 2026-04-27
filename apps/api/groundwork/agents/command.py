import logging
from dataclasses import dataclass
from typing import Literal

from groundwork_shared.grammar import COMPONENT_KINDS, NodeKind

from groundwork.agents.parsing import extract_json_object
from groundwork.llm.provider import LLMProvider
from groundwork.llm.types import LlmMessage

logger = logging.getLogger(__name__)

_MAX_CLAIMS = 3
_MAX_GATHER = 12
_REPLY_LIMIT = 240
_QUERY_LIMIT = 300
_CLAIM_LIMIT = 300

_FALLBACK_REPLY = "I can gather components from the corpus or frame a question as claims to test."

_SYSTEM = (
    "You are the command interpreter for an argumentation workbench. The analyst works over a "
    "corpus of Toulmin arguments whose components are: claim, grounds, warrant, backing, "
    "qualifier, rebuttal. Translate the analyst's request into exactly one directive:\n"
    '- "gather": the analyst wants existing components pulled onto their canvas. Set "query" to '
    'the retrieval topic (not the verb) and "kinds" to the component kinds requested, or [] for '
    'every kind. Set "count" to the number of components the analyst asked for ("a", "an", or '
    '"one" mean 1; "a couple" means 2; "a few" means 3), or null when no amount is stated. '
    "Evidence and data mean grounds; assumptions mean warrants; objections and "
    "counterarguments mean rebuttals.\n"
    '- "frame": the analyst poses a hypothesis to lay out as claim pills to test. Set "claims" to '
    "1-3 short declarative claim statements worth testing; for a yes/no question, give the claim "
    "and its direct opposite.\n"
    '- "ask": the analyst wants a grounded written answer - an explanation, a synthesis, or a '
    'step-by-step plan - drawn from the corpus, not new pills. Set "question" to the analyst\'s '
    "question in their own words.\n"
    '- "unclear": none fit.\n'
    'Prefer "frame" when the analyst wants competing claims to weigh, and "ask" when they want '
    "prose or a plan that reasons over the evidence.\n"
    'Always set "reply": one short sentence, in the analyst\'s terms, saying what you did (or '
    "for unclear, what you can do).\n"
    'Output ONLY a JSON object {"intent": "gather|frame|ask|unclear", "reply": "...", '
    '"query": "...", "kinds": [...], "count": null, "claims": [...], "question": "..."}. '
    "No prose, no code fences."
)

Intent = Literal["gather", "frame", "ask", "unclear"]

_KIND_ALIASES: dict[str, NodeKind] = {
    **{kind.value: kind for kind in COMPONENT_KINDS},
    "evidence": NodeKind.GROUNDS,
    "data": NodeKind.GROUNDS,
    "ground": NodeKind.GROUNDS,
    "assumption": NodeKind.WARRANT,
    "hypothesis": NodeKind.CLAIM,
    "hypothese": NodeKind.CLAIM,
    "objection": NodeKind.REBUTTAL,
    "counterargument": NodeKind.REBUTTAL,
    "counterclaim": NodeKind.REBUTTAL,
}


@dataclass(frozen=True)
class Directive:
    intent: Intent
    reply: str
    query: str = ""
    kinds: tuple[NodeKind, ...] = ()
    count: int | None = None
    claims: tuple[str, ...] = ()
    question: str = ""


def _coerce_count(raw: object) -> int | None:
    if isinstance(raw, bool) or not isinstance(raw, (int, float, str)):
        return None
    try:
        count = int(raw)
    except (TypeError, ValueError):
        return None
    if count < 1:
        return None
    return min(count, _MAX_GATHER)


def _coerce_kinds(raw: object) -> tuple[NodeKind, ...]:
    if not isinstance(raw, list):
        return ()
    kinds: list[NodeKind] = []
    for entry in raw:
        token = str(entry).strip().lower()
        kind = _KIND_ALIASES.get(token) or _KIND_ALIASES.get(token.rstrip("s"))
        if kind is not None and kind not in kinds:
            kinds.append(kind)
    return tuple(kinds)


def _coerce_claims(raw: object) -> tuple[str, ...]:
    if not isinstance(raw, list):
        return ()
    claims: list[str] = []
    for entry in raw:
        text = str(entry).strip()[:_CLAIM_LIMIT]
        if text and text not in claims:
            claims.append(text)
    return tuple(claims[:_MAX_CLAIMS])


def coerce_directive(data: object, utterance: str) -> Directive:
    if not isinstance(data, dict):
        return Directive(intent="unclear", reply=_FALLBACK_REPLY)
    reply = str(data.get("reply", "")).strip()[:_REPLY_LIMIT]
    intent = str(data.get("intent", "")).strip().lower()
    if intent == "gather":
        query = str(data.get("query", "")).strip()[:_QUERY_LIMIT] or utterance[:_QUERY_LIMIT]
        return Directive(
            intent="gather",
            reply=reply or "Gathering matching components.",
            query=query,
            kinds=_coerce_kinds(data.get("kinds")),
            count=_coerce_count(data.get("count")),
        )
    if intent == "frame":
        claims = _coerce_claims(data.get("claims"))
        if claims:
            return Directive(
                intent="frame",
                reply=reply or "Framed the question as claims to test.",
                claims=claims,
            )
    if intent == "ask":
        question = str(data.get("question", "")).strip()[:_QUERY_LIMIT] or utterance[:_QUERY_LIMIT]
        return Directive(
            intent="ask",
            reply=reply or "Answering from the corpus.",
            question=question,
        )
    return Directive(intent="unclear", reply=reply or _FALLBACK_REPLY)


async def interpret(utterance: str, provider: LLMProvider) -> Directive:
    messages = [
        LlmMessage(role="system", content=_SYSTEM),
        LlmMessage(role="user", content=f"ANALYST REQUEST: {utterance.strip()}"),
    ]
    try:
        resp = await provider.complete_with_tools(messages, [], temperature=0.0, json_object=True)
    except Exception as exc:
        logger.warning("command_interpret_failed error=%s", exc)
        return Directive(intent="unclear", reply=_FALLBACK_REPLY)
    parsed = extract_json_object(resp.content)
    if parsed is None:
        logger.warning("command_interpret_unparseable content=%r", resp.content[:200])
        return Directive(intent="unclear", reply=_FALLBACK_REPLY)
    return coerce_directive(parsed, utterance)
