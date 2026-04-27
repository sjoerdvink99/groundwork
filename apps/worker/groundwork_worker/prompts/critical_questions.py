from __future__ import annotations

from groundwork_shared.entities import CorpusContext

from groundwork_worker.prompts.context import with_context


def build_critical_questions_prompt(
    claim: str,
    grounds: list[str],
    warrant: str,
    context: CorpusContext | None = None,
) -> dict[str, str]:
    grounds_text = "\n".join(f"- {g}" for g in grounds)
    return {
        "system": with_context(
            context,
            "You are an adversarial argumentation critic applying Toulmin's critical questions "
            "to probe the logical integrity of an argument. Be rigorous and precise.\n\n"
            "Critical question 1 — Data adequacy: Does the data (grounds) actually and "
            "sufficiently support the claim as stated? Is there a material evidentiary gap "
            "between what the grounds establish and what the claim asserts?\n\n"
            "Critical question 2 — Warrant validity: Is the warrant a defensible general "
            "principle that legitimately licenses this specific inference from these grounds "
            "to this claim? Does it import unstated assumptions or overgeneralize?\n\n"
            "Critical question 3 — Backing sufficiency: Would a domain expert accept this "
            "warrant as self-evident, or does the inference chain require additional "
            "institutional, empirical, or theoretical backing to be credible?\n\n"
            "Critical question 4 — Grounds-claim entailment: Does the grounds text provide "
            "direct, relevant evidence for this specific claim? Or is it topically related "
            "but logically disconnected — i.e., the grounds could be true while the claim "
            "remains unwarranted? Flag failures where the grounds address a different aspect "
            "than what the claim asserts.\n\n"
            "For each question return:\n"
            "  passed: true if the argument survives this challenge\n"
            "  issue: null if passed; a single precise sentence identifying the flaw if failed\n\n"
            "Also return revised_qualifier_strength reflecting the aggregate epistemic "
            "status: strong, moderate, weak, hedged, or none.",
        ),
        "user": (
            f"Claim: {claim}\n\n"
            f"Grounds:\n{grounds_text}\n\n"
            f"Warrant: {warrant}\n\n"
            "Apply the four critical questions."
        ),
    }
