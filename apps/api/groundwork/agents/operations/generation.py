import logging
from typing import Any
from uuid import UUID

from groundwork_shared.grammar import (
    ATTACK_LEVELS,
    STRUCTURAL_RELATION,
    EdgeKind,
    NodeKind,
    Proposal,
    ProposalLink,
    structural_target,
    validate_proposal,
)

from groundwork.agents.context import OperationContext
from groundwork.agents.handles import (
    HandleTable,
    argument_text,
    build_handle_table,
    load_arguments,
)
from groundwork.agents.operations.counters import adversarial_counters, counter_rows
from groundwork.agents.operations.structure import compute_gaps, gap_section
from groundwork.agents.outcome import OperationOutcome
from groundwork.agents.parsing import extract_json_array, indexed_items, text_field
from groundwork.agents.reporting import plural
from groundwork.llm.errors import ModelReplyError
from groundwork.llm.provider import LLMProvider
from groundwork.llm.types import LlmMessage
from groundwork.repositories.models import ArgumentModel

logger = logging.getLogger(__name__)

_PROMPT_TEXT_CHARS = 220
_CLAIM_CANDIDATES = 4
_CLAIM_EVIDENCE_LIMIT = 14
_REBUTTAL_CANDIDATES = 4
_COMPLETE_CANDIDATES = 6
_PROMPT_ARGUMENTS = 4
_ATTACK_LEVELS = frozenset(level.value for level in ATTACK_LEVELS)
_GAP_COMPONENT = {
    "missing_warrant": NodeKind.WARRANT,
    "missing_backing": NodeKind.BACKING,
    "unaddressed_rebuttal": NodeKind.QUALIFIER,
}
_CLAIM_SYSTEM = (
    "You are a claim generator for Toulmin argumentation. Given a numbered list of "
    "EVIDENCE items, propose defensible claims that the evidence collectively supports. "
    "Each claim must be grounded in specific evidence items (by number) and licensed by a "
    f"warrant. Propose up to {_CLAIM_CANDIDATES} claims, strongest first. Output ONLY a JSON "
    'array: [{"text": "<claim>", "warrant": "<one sentence linking evidence to claim>", '
    '"supporting": [<evidence numbers>]}]. No prose, no code fences.'
)
_REBUTTAL_SYSTEM = (
    "You are a rebuttal generator for Toulmin argumentation. You are given TARGET arguments "
    "(claim, grounds, warrant) and numbered CORPUS COUNTER-EVIDENCE. Propose rebuttals that "
    'attack one target at exactly one level: "claim" (deny the conclusion), "grounds" '
    '(contest the evidence), or "warrant" (challenge the inference from grounds to claim). '
    "Ground each rebuttal in the numbered counter-evidence when it applies; if none applies, "
    f"propose the strongest principled rebuttal. Propose up to {_REBUTTAL_CANDIDATES} "
    'rebuttals, strongest first. Output ONLY a JSON array: [{"text": "<one- or two-sentence '
    'rebuttal>", "attack_level": "claim|grounds|warrant", "target": "<target tag, e.g. A1>", '
    '"grounded_in": [<counter-evidence numbers>]}]. No prose, no code fences.'
)
_COMPLETE_SYSTEM = (
    "You are an argument completer for Toulmin argumentation. You are given ARGUMENTS and "
    "their detected structural GAPS, numbered. Draft the missing component for each gap you "
    "can support from the argument's own content: for a missing warrant, state the general "
    "rule that licenses the inference from the grounds to the claim; for missing backing, "
    "state what supports the warrant's authority; for an unaddressed rebuttal, draft a "
    "qualifier that scopes the claim to accommodate the rebuttal. Output ONLY a JSON array: "
    '[{"gap": <gap number>, "text": "<component text>", "rationale": "<at most 15 words>"}]. '
    "No prose, no code fences."
)


def _proposal_fields(proposal: Proposal) -> dict[str, Any] | None:
    violations = validate_proposal(proposal)
    if violations:
        logger.warning("proposal_rejected kind=%s violations=%s", proposal.kind, violations)
        return None
    return {
        "kind": proposal.kind.value,
        "links": [
            {
                "relation": link.relation.value,
                "source": link.source.value,
                "target": link.target.value,
                "handle": link.handle,
            }
            for link in proposal.links
        ],
    }


def _claim_evidence_link(handle: str) -> ProposalLink:
    suffix = handle.split(".", 1)[1] if "." in handle else ""
    if suffix.startswith("G"):
        return ProposalLink(EdgeKind.GROUNDS_FOR, NodeKind.GROUNDS, NodeKind.CLAIM, handle)
    if suffix.startswith("B"):
        return ProposalLink(EdgeKind.DRAWS_ON, NodeKind.CLAIM, NodeKind.BACKING, handle)
    return ProposalLink(EdgeKind.DRAWS_ON, NodeKind.CLAIM, NodeKind.CLAIM, handle)


def _argument_lines(arguments: list[ArgumentModel], table: HandleTable) -> str:
    lines: list[str] = []
    for arg in arguments[:_PROMPT_ARGUMENTS]:
        tag = table.tag_for(arg.id) or ""
        claim = argument_text(arg)
        lines.append(f"{tag} claim: {claim.strip()[:_PROMPT_TEXT_CHARS]}")
        for g in arg.grounds[:2]:
            lines.append(f"{tag} grounds: {g.text.strip()[:_PROMPT_TEXT_CHARS]}")
        if arg.warrants:
            lines.append(f"{tag} warrant: {arg.warrants[0].text.strip()[:_PROMPT_TEXT_CHARS]}")
        else:
            lines.append(f"{tag} warrant: (absent)")
    return "\n".join(lines)


async def _complete_json_array(
    provider: LLMProvider, system: str, user: str
) -> list[dict[str, Any]]:
    messages = [
        LlmMessage(role="system", content=system),
        LlmMessage(role="user", content=user),
    ]
    content = await provider.complete(messages, temperature=0.2)
    parsed = extract_json_array(content)
    if parsed is None:
        raise ModelReplyError("no candidate could be read from the reply")
    return [entry for entry in parsed if isinstance(entry, dict)]


def coerce_claim_candidates(
    parsed: list[dict[str, Any]], evidence: list[tuple[str, str]]
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    for entry in parsed:
        text = text_field(entry, "text")
        if not text:
            continue
        handles = indexed_items(entry, "supporting", [handle for handle, _ in evidence])
        proposal = Proposal(
            kind=NodeKind.CLAIM,
            text=text,
            links=tuple(_claim_evidence_link(h) for h in handles),
        )
        fields = _proposal_fields(proposal)
        if fields is None:
            continue
        candidates.append(
            {
                "text": text,
                "warrant": text_field(entry, "warrant")[:240],
                "supporting": handles,
                **fields,
            }
        )
    return candidates[:_CLAIM_CANDIDATES]


async def generate_claim_candidates(
    arguments: list[ArgumentModel],
    table: HandleTable,
    provider: LLMProvider,
    hint: str | None = None,
) -> list[dict[str, Any]]:
    evidence: list[tuple[str, str]] = []
    for arg in arguments:
        tag = table.tag_for(arg.id) or ""
        for gi, g in enumerate(arg.grounds, start=1):
            evidence.append((f"{tag}.G{gi}", g.text))
        for bi, b in enumerate(arg.backings, start=1):
            evidence.append((f"{tag}.B{bi}", b.text))
        if not arg.grounds and not arg.backings and arg.claims:
            evidence.append((tag, arg.claims[0].text))
    evidence = evidence[:_CLAIM_EVIDENCE_LIMIT]
    if not evidence:
        return []

    numbered = "\n".join(
        f"{i}. [{h}] {t.strip()[:_PROMPT_TEXT_CHARS]}" for i, (h, t) in enumerate(evidence, 1)
    )
    user = f"EVIDENCE:\n{numbered}"
    if hint:
        user += f"\n\nDIRECTION: {hint.strip()[:200]}"
    parsed = await _complete_json_array(provider, _CLAIM_SYSTEM, user)
    return coerce_claim_candidates(parsed, evidence)


def _claim_candidates_section(candidates: list[dict[str, Any]]) -> str:
    lines = ["=== Candidate claims (grounded in the evidence) ==="]
    if not candidates:
        lines.append("The evidence did not support any confident candidate claim.")
    for i, c in enumerate(candidates, start=1):
        support = ", ".join(c["supporting"]) or "—"
        lines.append(f"{i}. {c['text']} (from {support}); warrant: {c['warrant']}")
    return "\n".join(lines)


def coerce_rebuttal_candidates(
    parsed: list[dict[str, Any]],
    target_tags: list[str],
    counter_handles: list[str],
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    for entry in parsed:
        text = text_field(entry, "text")
        if not text:
            continue
        level = text_field(entry, "attack_level").lower()
        if level not in _ATTACK_LEVELS:
            level = "claim"
        target = text_field(entry, "target").upper()
        if target not in target_tags:
            target = target_tags[0] if target_tags else ""
        grounded = indexed_items(entry, "grounded_in", counter_handles)
        links = [ProposalLink(EdgeKind.REBUTS, NodeKind.REBUTTAL, NodeKind(level), target)]
        links.extend(
            ProposalLink(EdgeKind.DRAWS_ON, NodeKind.REBUTTAL, NodeKind.CLAIM, h) for h in grounded
        )
        fields = _proposal_fields(Proposal(kind=NodeKind.REBUTTAL, text=text, links=tuple(links)))
        if fields is None:
            continue
        candidates.append(
            {
                "text": text,
                "attack_level": level,
                "target": target,
                "grounded_in": grounded,
                **fields,
            }
        )
    return candidates[:_REBUTTAL_CANDIDATES]


async def generate_rebuttal_candidates(
    targets: list[ArgumentModel],
    counters: list[ArgumentModel],
    table: HandleTable,
    provider: LLMProvider,
    hint: str | None = None,
) -> list[dict[str, Any]]:
    target_tags = [tag for arg in targets if (tag := table.tag_for(arg.id))]
    if not target_tags:
        return []
    counter_handles = [tag for c in counters if (tag := table.tag_for(c.id))]
    numbered_counters = "\n".join(
        f"{i}. {c.claims[0].text.strip()[:_PROMPT_TEXT_CHARS]}"
        for i, c in enumerate(counters, start=1)
    )
    user = f"TARGETS:\n{_argument_lines(targets, table)}"
    user += f"\n\nCOUNTER-EVIDENCE:\n{numbered_counters or '(none found in the corpus)'}"
    if hint:
        user += f"\n\nATTACK FOCUS: {hint.strip()[:200]}"
    parsed = await _complete_json_array(provider, _REBUTTAL_SYSTEM, user)
    return coerce_rebuttal_candidates(parsed, target_tags, counter_handles)


def _rebuttal_section(counters: list[dict[str, Any]], candidates: list[dict[str, Any]]) -> str:
    lines = ["=== Corpus counter-evidence ==="]
    if not counters:
        lines.append("No opposing arguments found in the corpus.")
    for c in counters:
        lines.append(f"{c['handle']}: {c['claim_text'][:140]}")
    lines.append("=== Proposed rebuttals ===")
    if not candidates:
        lines.append("No confident rebuttal could be proposed.")
    for i, c in enumerate(candidates, start=1):
        grounded = ", ".join(c["grounded_in"]) or "principled"
        lines.append(
            f"{i}. attacks {c['target']} at the {c['attack_level']} level "
            f"(grounded in {grounded}): {c['text']}"
        )
    return "\n".join(lines)


def coerce_completion_candidates(
    parsed: list[dict[str, Any]],
    gaps: list[dict[str, Any]],
    table: HandleTable,
) -> list[dict[str, Any]]:
    filled: set[int] = set()
    candidates: list[dict[str, Any]] = []
    for entry in parsed:
        text = text_field(entry, "text")
        if not text:
            continue
        try:
            pos = int(entry.get("gap", 0))
        except (TypeError, ValueError):
            continue
        if not (1 <= pos <= len(gaps)) or pos in filled:
            continue
        filled.add(pos)
        gap = gaps[pos - 1]
        argument_id = gap["argument_id"]
        kind = _GAP_COMPONENT.get(gap["gap_type"], NodeKind.WARRANT)
        handle = table.tag_for(UUID(argument_id)) or ""
        relation = STRUCTURAL_RELATION[kind]
        target = structural_target(kind)
        links = (ProposalLink(relation, kind, target, handle),) if target else ()
        fields = _proposal_fields(Proposal(kind=kind, text=text, links=links))
        if fields is None:
            continue
        candidates.append(
            {
                "gap_type": gap["gap_type"],
                "component_type": kind.value,
                "for_handle": handle,
                "argument_id": argument_id,
                "text": text,
                "rationale": str(entry.get("rationale", "")).strip()[:200],
                **fields,
            }
        )
    return candidates[:_COMPLETE_CANDIDATES]


async def generate_completion_candidates(
    arguments: list[ArgumentModel],
    gaps: list[dict[str, Any]],
    table: HandleTable,
    provider: LLMProvider,
    hint: str | None = None,
) -> list[dict[str, Any]]:
    if not gaps:
        return []
    numbered = "\n".join(
        f"{i}. {table.tag_for(UUID(g['argument_id'])) or ''} {g['gap_type']} — {g['description']}"
        for i, g in enumerate(gaps[:_COMPLETE_CANDIDATES], start=1)
    )
    user = f"ARGUMENTS:\n{_argument_lines(arguments, table)}\n\nGAPS:\n{numbered}"
    if hint:
        user += f"\n\nFOCUS: {hint.strip()[:200]}"
    parsed = await _complete_json_array(provider, _COMPLETE_SYSTEM, user)
    return coerce_completion_candidates(parsed, gaps[:_COMPLETE_CANDIDATES], table)


def _complete_section(
    gaps: list[dict[str, Any]], candidates: list[dict[str, Any]], table: HandleTable
) -> str:
    lines = [gap_section(gaps, table), "=== Drafted components ==="]
    if not candidates:
        lines.append("No component could be drafted from the argument's own content.")
    for c in candidates:
        lines.append(
            f"{c['for_handle']} {c['component_type']} (fills {c['gap_type']}): {c['text']}"
        )
    return "\n".join(lines)


async def run_claim(ctx: OperationContext) -> OperationOutcome:
    arguments = await load_arguments(ctx.selected_argument_ids, ctx.session)
    table = build_handle_table(arguments)
    ctx.reporter.step(f"Read the evidence in {plural(len(arguments), 'argument')}")
    candidates = await generate_claim_candidates(arguments, table, ctx.provider, ctx.hint)
    ctx.reporter.step(f"Proposed {plural(len(candidates), 'claim')} that the evidence supports")
    return OperationOutcome(
        handles=table,
        payload={
            "type": "generate",
            "candidates": candidates,
            "evidence_pool_size": len(arguments),
        },
        results_context=_claim_candidates_section(candidates),
    )


async def run_rebuttal(ctx: OperationContext) -> OperationOutcome:
    arguments = await load_arguments(ctx.selected_argument_ids, ctx.session)
    counters = await adversarial_counters(arguments, ctx)
    table = build_handle_table(arguments + counters)
    rows = counter_rows(counters, table)
    ctx.reporter.step(f"Searched the corpus for counter-evidence and found {len(rows)}")
    candidates = await generate_rebuttal_candidates(
        arguments, counters, table, ctx.provider, ctx.hint
    )
    ctx.reporter.step(f"Proposed {plural(len(candidates), 'rebuttal')}")
    return OperationOutcome(
        handles=table,
        payload={"type": "rebuttal", "counters": rows, "candidates": candidates},
        results_context=_rebuttal_section(rows, candidates),
    )


async def run_complete(ctx: OperationContext) -> OperationOutcome:
    arguments = await load_arguments(ctx.selected_argument_ids, ctx.session)
    table = build_handle_table(arguments)
    gaps = await compute_gaps(table.argument_ids(), ctx.session)
    ctx.reporter.step(f"Found {plural(len(gaps), 'structural gap')}")
    candidates = await generate_completion_candidates(
        arguments, gaps, table, ctx.provider, ctx.hint
    )
    ctx.reporter.step(f"Drafted {plural(len(candidates), 'component')} to fill them")
    return OperationOutcome(
        handles=table,
        payload={"type": "complete", "candidates": candidates, "gaps": gaps},
        results_context=_complete_section(gaps, candidates, table),
    )
