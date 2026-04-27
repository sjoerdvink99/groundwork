from __future__ import annotations

from groundwork_shared.entities import CorpusContext

from groundwork_worker.prompts.context import build_context_block


def build_community_summary_prompt(
    arguments: list[dict], context: CorpusContext | None = None
) -> dict[str, str]:
    formatted = []
    for i, arg in enumerate(arguments, 1):
        parts = [f"Argument {i}:"]
        if arg.get("claim"):
            parts.append(f"  Claim [{arg.get('claim_type', '')}]: {arg['claim']}")
        for g in arg.get("grounds", []):
            parts.append(f"  Grounds [{g.get('type', '')}]: {g['text']}")
        if arg.get("warrant"):
            parts.append(f"  Warrant [{arg.get('warrant_type', '')}]: {arg['warrant']}")
        for r in arg.get("rebuttals", []):
            parts.append(f"  Rebuttal [{r.get('type', '')}]: {r['text']}")
        formatted.append("\n".join(parts))

    args_text = "\n\n".join(formatted)
    context_block = build_context_block(context)

    system_parts: list[str] = []
    if context_block:
        system_parts.append(context_block)
    system_parts.append(
        "You are an expert in argumentation analysis. Given a cluster of related arguments "
        "extracted from a document corpus, produce a structured synthesis.\n\n"
        "Return:\n"
        "  label: a 3–5 word descriptive label for this argumentative community\n"
        "  summary: 2–3 paragraphs synthesising the community's argumentative content — "
        "what is collectively being argued, what evidence is marshalled, what warrants "
        "are shared, and what rebuttals or tensions exist within the community\n"
        "  main_claim: the single most representative claim across these arguments\n"
        "  shared_warrant_theme: the common inferential principle linking grounds to "
        "claims across this community, in one sentence\n\n"
        "Be precise, evidence-anchored, and avoid hallucinating content not present "
        "in the arguments below."
    )

    return {
        "system": "\n\n".join(system_parts),
        "user": f"Argumentative community:\n\n{args_text}\n\nSynthesize this community.",
    }


def build_implicit_warrant_prompt(
    claim: str,
    claim_type: str,
    grounds: list[str],
    context_segments: list[str],
    context: CorpusContext | None = None,
) -> dict[str, str]:
    grounds_text = "\n".join(f"- {g}" for g in grounds)
    context_text = "\n\n".join(context_segments) if context_segments else "None available."
    context_block = build_context_block(context)

    system_parts: list[str] = []
    if context_block:
        system_parts.append(context_block)
    system_parts.append(
        "You are an expert in argumentation theory. Your task is to infer the implicit "
        "warrant that connects a set of grounds to a claim.\n\n"
        "A warrant is a general, domain-appropriate principle that licenses the inference "
        "from grounds to claim. It should be:\n"
        "  - Explicit: stated as a general rule, not a restatement of the grounds or claim\n"
        "  - Precise: specific enough to be falsifiable\n"
        "  - Defensible: a principle a domain expert would recognise as legitimate\n\n"
        "Use the surrounding context segments (neighboring paragraphs) to inform your "
        "inference about what implicit reasoning links the evidence to the conclusion.\n\n"
        "Return the warrant text, its type (causal/analogical/authoritative/sign/"
        "statistical/definitional), and your reasoning_trace explaining how you derived "
        "the warrant."
    )

    return {
        "system": "\n\n".join(system_parts),
        "user": (
            f"Claim [{claim_type}]: {claim}\n\n"
            f"Grounds:\n{grounds_text}\n\n"
            f"Context from surrounding paragraphs:\n{context_text}\n\n"
            "Infer the implicit warrant."
        ),
    }
