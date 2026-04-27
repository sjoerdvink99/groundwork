import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID

from groundwork_shared.enums import OperationType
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
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.agents.context import OperationContext
from groundwork.agents.handles import (
    HandleTable,
    argument_text,
    build_handle_table,
    load_arguments,
)
from groundwork.agents.parsing import extract_json_array
from groundwork.llm.provider import LLMProvider
from groundwork.llm.types import LlmMessage
from groundwork.repositories.models import (
    ArgumentModel,
    BackingModel,
    RebuttalModel,
    TopicClusterModel,
    WarrantModel,
    WarrantSimilarityModel,
)
from groundwork.services.search import semantic_search

logger = logging.getLogger(__name__)

_ADVERSARIAL_PREFIX = "counter-argument challenge rebuttal opposing: "
_ADVERSARIAL_LIMIT = 8
_INQUIRE_RETRIEVAL = 8
_INQUIRE_POOL = 12
_CLAIM_CANDIDATES = 4
_CLAIM_EVIDENCE_LIMIT = 14
_REBUTTAL_CANDIDATES = 4
_COMPLETE_CANDIDATES = 6
_PROMPT_ARGUMENTS = 4
_PROMPT_TEXT_CHARS = 220

_ATTACK_LEVELS = frozenset(level.value for level in ATTACK_LEVELS)
_GAP_COMPONENT = {
    "missing_warrant": NodeKind.WARRANT,
    "missing_backing": NodeKind.BACKING,
    "unaddressed_rebuttal": NodeKind.QUALIFIER,
}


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


@dataclass
class OperationOutcome:
    handles: HandleTable
    payload: dict[str, Any] | None = None
    results_context: str = ""
    reasoning: list[str] = field(default_factory=list)
    argument_ids: list[UUID] = field(default_factory=list)


async def compute_gaps(ids: list[UUID], session: AsyncSession) -> list[dict[str, Any]]:
    warrants, rebuttals = await asyncio.gather(
        session.execute(select(WarrantModel).where(WarrantModel.argument_id.in_(ids))),
        session.execute(
            select(RebuttalModel).where(
                RebuttalModel.argument_id.in_(ids), RebuttalModel.addressed == "no"
            )
        ),
    )
    warrant_rows = list(warrants.scalars().all())
    rebuttal_rows = list(rebuttals.scalars().all())

    warrant_argument_ids = {w.argument_id for w in warrant_rows}
    warrant_ids = [w.id for w in warrant_rows]

    backing_counts: dict[UUID, int] = {}
    if warrant_ids:
        backing_rows = (
            (
                await session.execute(
                    select(BackingModel).where(BackingModel.warrant_id.in_(warrant_ids))
                )
            )
            .scalars()
            .all()
        )
        for b in backing_rows:
            if b.warrant_id is not None:
                backing_counts[b.warrant_id] = backing_counts.get(b.warrant_id, 0) + 1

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
        if backing_counts.get(w.id, 0) == 0:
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


_ROBUSTNESS_RANK = {"exposed": 0, "thin": 1, "supported": 2}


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
                "warrant_type": warrant.warrant_type if warrant else "none",
                "has_backing": len(arg.backings) > 0,
                "roles": roles,
                "linchpin_type": load_bearing[0]["type"] if load_bearing else None,
            }
        )
    return chains


async def adversarial_counters(
    arguments: list[ArgumentModel], ctx: OperationContext
) -> list[ArgumentModel]:
    claim_texts = [a.claims[0].text for a in arguments[:3] if a.claims]
    if not claim_texts:
        return []
    query = _ADVERSARIAL_PREFIX + " ".join(t[:100] for t in claim_texts)
    candidate_ids = await semantic_search(
        query, ctx.corpus_id, ctx.embedding_repo, limit=_ADVERSARIAL_LIMIT
    )
    existing = {a.id for a in arguments}
    new_ids = [aid for aid in candidate_ids if aid not in existing]
    counters = await load_arguments(new_ids, ctx)
    return [c for c in counters if c.claims]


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
                "title": f"Fragile — rests on a {crit['type']}" if crit else "Fragile argument",
                "detail": crit["reason"] if crit else "Depends on a single component.",
                "robustness": r["robustness"],
                "rank": _WEAKNESS_ORDER["linchpin"],
            }
        )

    for c in counters:
        items.append(
            {
                "kind": "counter",
                "counter_argument_id": c["argument_id"],
                "title": "Corpus counter-evidence",
                "detail": c["claim_text"][:200],
                "rank": _WEAKNESS_ORDER["counter"],
            }
        )

    items.sort(key=lambda it: it["rank"])
    return items


def _counter_rows(counters: list[ArgumentModel], table: HandleTable) -> list[dict[str, Any]]:
    return [
        {
            "argument_id": str(c.id),
            "handle": table.tag_for(c.id) or "",
            "claim_text": c.claims[0].text,
        }
        for c in counters
    ]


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
    provider: LLMProvider, system: str, user: str, label: str
) -> list[dict[str, Any]]:
    messages = [
        LlmMessage(role="system", content=system),
        LlmMessage(role="user", content=user),
    ]
    try:
        resp = await provider.complete_with_tools(messages, [], temperature=0.2)
    except Exception as exc:
        logger.warning("%s_generation_failed error=%s", label, exc)
        return []
    parsed = extract_json_array(resp.content)
    if parsed is None:
        logger.warning("%s_generation_unparseable content=%r", label, resp.content[:200])
        return []
    return [entry for entry in parsed if isinstance(entry, dict)]


_CLAIM_SYSTEM = (
    "You are a claim generator for Toulmin argumentation. Given a numbered list of "
    "EVIDENCE items, propose defensible claims that the evidence collectively supports. "
    "Each claim must be grounded in specific evidence items (by number) and licensed by a "
    f"warrant. Propose up to {_CLAIM_CANDIDATES} claims, strongest first. Output ONLY a JSON "
    'array: [{"text": "<claim>", "warrant": "<one sentence linking evidence to claim>", '
    '"supporting": [<evidence numbers>]}]. No prose, no code fences.'
)


def coerce_claim_candidates(
    parsed: list[dict[str, Any]], evidence: list[tuple[str, str]]
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    for entry in parsed:
        text = str(entry.get("text", "")).strip()
        if not text:
            continue
        handles: list[str] = []
        for idx in entry.get("supporting", []):
            try:
                pos = int(idx)
            except (TypeError, ValueError):
                continue
            if 1 <= pos <= len(evidence):
                handles.append(evidence[pos - 1][0])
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
                "warrant": str(entry.get("warrant", "")).strip()[:240],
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
    parsed = await _complete_json_array(provider, _CLAIM_SYSTEM, user, "claim")
    return coerce_claim_candidates(parsed, evidence)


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


def coerce_rebuttal_candidates(
    parsed: list[dict[str, Any]],
    target_tags: list[str],
    counter_handles: list[str],
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    for entry in parsed:
        text = str(entry.get("text", "")).strip()
        if not text:
            continue
        level = str(entry.get("attack_level", "")).strip().lower()
        if level not in _ATTACK_LEVELS:
            level = "claim"
        target = str(entry.get("target", "")).strip().upper()
        if target not in target_tags:
            target = target_tags[0] if target_tags else ""
        grounded: list[str] = []
        for idx in entry.get("grounded_in", []):
            try:
                pos = int(idx)
            except (TypeError, ValueError):
                continue
            if 1 <= pos <= len(counter_handles):
                grounded.append(counter_handles[pos - 1])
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
    parsed = await _complete_json_array(provider, _REBUTTAL_SYSTEM, user, "rebuttal")
    return coerce_rebuttal_candidates(parsed, target_tags, counter_handles)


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


def coerce_completion_candidates(
    parsed: list[dict[str, Any]],
    gaps: list[dict[str, Any]],
    table: HandleTable,
) -> list[dict[str, Any]]:
    filled: set[int] = set()
    candidates: list[dict[str, Any]] = []
    for entry in parsed:
        text = str(entry.get("text", "")).strip()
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
    parsed = await _complete_json_array(provider, _COMPLETE_SYSTEM, user, "complete")
    return coerce_completion_candidates(parsed, gaps[:_COMPLETE_CANDIDATES], table)


def _gap_section(items: list[dict[str, Any]], table: HandleTable) -> str:
    lines = ["=== Detected gaps ==="]
    if not items:
        lines.append("No structural gaps detected.")
    for it in items:
        tag = table.tag_for(UUID(it["argument_id"])) or it["argument_id"][:8]
        lines.append(f"{tag}: {it['gap_type']} — {it['description']}")
    return "\n".join(lines)


def _stability_section(results: list[dict[str, Any]], table: HandleTable) -> str:
    lines = ["=== Structural robustness ==="]
    for r in results:
        tag = table.tag_for(UUID(r["argument_id"])) or r["argument_id"][:8]
        reasons = "; ".join(item["reason"] for item in r["load_bearing"]) or "none"
        lines.append(f"{tag}: {r['robustness']} — load-bearing: {reasons}")
    return "\n".join(lines)


def _trace_section(chains: list[dict[str, Any]], table: HandleTable) -> str:
    lines = ["=== Inference chains ==="]
    for c in chains:
        tag = table.tag_for(UUID(c["argument_id"])) or c["argument_id"][:8]
        lines.append(
            f"{tag}: grounds → warrant ({c['warrant_type']}) → claim; "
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


def _weakness_section(items: list[dict[str, Any]]) -> str:
    lines = ["=== Vulnerabilities (ranked) ==="]
    if not items:
        lines.append("No structural, robustness, or counter-evidence weaknesses detected.")
    for it in items:
        handle = it.get("handle") or (it.get("counter_argument_id", "")[:8])
        lines.append(f"{handle} [{it['kind']}] {it['title']} — {it['detail'][:120]}")
    return "\n".join(lines)


def _claim_candidates_section(candidates: list[dict[str, Any]]) -> str:
    lines = ["=== Candidate claims (grounded in the evidence) ==="]
    if not candidates:
        lines.append("The evidence did not support any confident candidate claim.")
    for i, c in enumerate(candidates, start=1):
        support = ", ".join(c["supporting"]) or "—"
        lines.append(f"{i}. {c['text']} (from {support}); warrant: {c['warrant']}")
    return "\n".join(lines)


def _complete_section(
    gaps: list[dict[str, Any]], candidates: list[dict[str, Any]], table: HandleTable
) -> str:
    lines = [_gap_section(gaps, table), "=== Drafted components ==="]
    if not candidates:
        lines.append("No component could be drafted from the argument's own content.")
    for c in candidates:
        lines.append(
            f"{c['for_handle']} {c['component_type']} (fills {c['gap_type']}): {c['text']}"
        )
    return "\n".join(lines)


def _inquire_sources(arguments: list[ArgumentModel], table: HandleTable) -> list[dict[str, Any]]:
    sources: list[dict[str, Any]] = []
    for arg in arguments:
        handle = table.tag_for(arg.id)
        if handle is None:
            continue
        claim_text = argument_text(arg)
        sources.append(
            {
                "handle": handle,
                "argument_id": str(arg.id),
                "claim_text": claim_text.strip()[:_PROMPT_TEXT_CHARS],
            }
        )
    return sources


async def run_inquiry(
    ctx: OperationContext,
    hint: str | None = None,
) -> OperationOutcome:
    question = (hint or "").strip()
    selected = list(ctx.selected_argument_ids)
    retrieved: list[UUID] = []
    if question and not selected:
        try:
            retrieved = await semantic_search(
                question, ctx.corpus_id, ctx.embedding_repo, limit=_INQUIRE_RETRIEVAL
            )
        except Exception as exc:
            logger.warning("inquire_retrieval_failed error=%s", exc)

    pool: list[UUID] = []
    for aid in [*selected, *retrieved]:
        if aid not in pool:
            pool.append(aid)
    pool = pool[:_INQUIRE_POOL]

    arguments = await load_arguments(pool, ctx)
    table = build_handle_table(arguments)
    sources = _inquire_sources(arguments, table)

    outcome = OperationOutcome(handles=table, argument_ids=table.argument_ids())
    outcome.payload = {"type": "inquire", "question": question, "sources": sources}
    if not arguments:
        outcome.results_context = "No arguments in the corpus matched this question."
    added = max(len(pool) - len(selected), 0)
    outcome.reasoning.append(
        f"Grounded the question in {len(arguments)} argument"
        f"{'s' if len(arguments) != 1 else ''} "
        f"({len(selected)} selected, {added} retrieved)"
    )
    return outcome


async def run_operation(
    operation: OperationType,
    ctx: OperationContext,
    provider: LLMProvider,
    hint: str | None = None,
) -> OperationOutcome:
    if operation == OperationType.INQUIRE:
        return await run_inquiry(ctx, hint)

    arg_ids = list(ctx.selected_argument_ids)
    arguments = await load_arguments(arg_ids, ctx)
    table = build_handle_table(arguments)
    n = len(arguments)
    outcome = OperationOutcome(handles=table, argument_ids=table.argument_ids())
    outcome.reasoning.append(f"Loaded {n} selected argument{'s' if n != 1 else ''}")

    if operation == OperationType.SUMMARIZE:
        labels = await cluster_labels(arguments, ctx.session)
        themes = compute_summary(arguments, table, labels)
        convergences = await compute_convergences(arg_ids, ctx.session, table)
        outcome.payload = {
            "type": "summarize",
            "themes": themes,
            "convergences": convergences,
            "argument_count": n,
        }
        outcome.results_context = _summary_section(themes, convergences)
        outcome.reasoning.append("Grouped claims by topic and aligned shared reasoning")
        return outcome

    if operation == OperationType.GAP:
        items = await compute_gaps(arg_ids, ctx.session)
        outcome.payload = {"type": "gap", "items": items}
        outcome.results_context = _gap_section(items, table)
        outcome.reasoning.append(f"Ran structural gap detection ({len(items)} gaps)")
        return outcome

    if operation == OperationType.STABILITY:
        results = structural_robustness(arguments)
        outcome.payload = {"type": "stability", "results": results}
        outcome.results_context = _stability_section(results, table)
        outcome.reasoning.append("Checked each argument's structural robustness")
        return outcome

    if operation == OperationType.WEAKNESS:
        gaps, counter_models = await asyncio.gather(
            compute_gaps(arg_ids, ctx.session),
            adversarial_counters(arguments, ctx),
        )
        counters = _counter_rows(counter_models, table)
        items = _weakness_items(gaps, structural_robustness(arguments), counters, table)
        outcome.payload = {"type": "weakness", "items": items}
        outcome.results_context = _weakness_section(items)
        outcome.argument_ids = table.argument_ids() + [c.id for c in counter_models]
        outcome.reasoning.append(
            f"Combined structural gaps, fragile arguments, and corpus counter-evidence "
            f"into {len(items)} ranked vulnerabilit{'y' if len(items) == 1 else 'ies'}"
        )
        return outcome

    if operation == OperationType.TRACE:
        robustness = {r["argument_id"]: r for r in structural_robustness(arguments)}
        chains = compute_trace(arguments, robustness)
        outcome.payload = {"type": "trace", "chains": chains}
        outcome.results_context = _trace_section(chains, table)
        outcome.reasoning.append("Reconstructed inference chains and identified linchpins")
        return outcome

    if operation == OperationType.COMPARE:
        pairs = await compute_warrant_pairs(arg_ids, ctx.session)
        robustness = {r["argument_id"]: r for r in structural_robustness(arguments)}
        profiles = _compare_profiles(arguments, table, robustness)
        outcome.payload = {"type": "compare", "arguments": profiles, "pairs": pairs}
        outcome.results_context = _compare_section(profiles, pairs, table)
        outcome.reasoning.append("Profiled and aligned the selected arguments")
        return outcome

    if operation == OperationType.CLAIM:
        outcome.reasoning[-1] = f"Read the evidence in {n} selected argument{'s' if n != 1 else ''}"
        candidates = await generate_claim_candidates(arguments, table, provider, hint)
        outcome.payload = {
            "type": "generate",
            "candidates": candidates,
            "evidence_pool_size": n,
        }
        outcome.results_context = _claim_candidates_section(candidates)
        outcome.reasoning.append(
            f"Synthesized {len(candidates)} candidate claim"
            f"{'s' if len(candidates) != 1 else ''} the evidence supports"
        )
        return outcome

    if operation == OperationType.REBUTTAL:
        counter_models = await adversarial_counters(arguments, ctx)
        table = build_handle_table(arguments + counter_models)
        outcome.handles = table
        outcome.argument_ids = table.argument_ids()
        counters = _counter_rows(counter_models, table)
        outcome.reasoning.append(
            f"Searched the corpus for counter-evidence ({len(counters)} found)"
        )
        candidates = await generate_rebuttal_candidates(
            arguments, counter_models, table, provider, hint
        )
        outcome.payload = {"type": "rebuttal", "counters": counters, "candidates": candidates}
        outcome.results_context = _rebuttal_section(counters, candidates)
        outcome.reasoning.append(
            f"Proposed {len(candidates)} rebuttal{'s' if len(candidates) != 1 else ''} "
            "grounded in the counter-evidence"
        )
        return outcome

    if operation == OperationType.COMPLETE:
        gaps = await compute_gaps(arg_ids, ctx.session)
        outcome.reasoning.append(
            f"Detected {len(gaps)} structural gap{'s' if len(gaps) != 1 else ''} to complete"
        )
        candidates = await generate_completion_candidates(arguments, gaps, table, provider, hint)
        outcome.payload = {"type": "complete", "candidates": candidates, "gaps": gaps}
        outcome.results_context = _complete_section(gaps, candidates, table)
        outcome.reasoning.append(
            f"Drafted {len(candidates)} candidate component"
            f"{'s' if len(candidates) != 1 else ''} to fill them"
        )
        return outcome

    return outcome
