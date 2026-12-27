from __future__ import annotations

from groundwork_shared.entities import CorpusContext

from groundwork_worker.prompts.context import with_context


def build_verification_prompt(
    claim: str,
    grounds: list[str],
    warrant: str,
    context: CorpusContext | None = None,
) -> dict[str, str]:
    grounds_text = "\n".join(f"- {g}" for g in grounds)
    return {
        "system": with_context(
            context,
            "You are an expert in argumentation analysis. Evaluate whether a warrant "
            "validly connects the given grounds to the claim.\n\n"
            "A warrant is the general principle that licenses the inference from grounds "
            "to claim. Assess it on logical validity, domain appropriateness, and precision.\n\n"
            "Additionally assess temporal validity:\n"
            "- Is this warrant likely to still hold today?\n"
            "- Has the field or domain shifted in ways that could invalidate the underlying principle?\n"
            "- If time-bounded, what is the estimated validity window?\n\n"
            "Return:\n"
            "- is_valid: true if the warrant genuinely bridges grounds to claim\n"
            "- reasoning: one paragraph explaining your assessment\n"
            "- refined_warrant: null in most cases. Give a replacement only when the original "
            "states a false or circular principle, or does not connect these grounds to this "
            "claim. A replacement is one sentence stating one general principle. Put caveats, "
            "missing evidence, and advice in reasoning, never in the warrant\n"
            "- valid_until_estimate_year: estimated year after which this warrant no longer "
            "applies, or null if the warrant is universal or its expiry cannot be determined",
        ),
        "user": (
            f"Claim: {claim}\n\n"
            f"Grounds:\n{grounds_text}\n\n"
            f"Warrant: {warrant}\n\n"
            "Evaluate this warrant."
        ),
    }
