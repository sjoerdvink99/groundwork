CLAIM_IDENTITY_SYSTEM = """You decide whether two sentences from the same document assert the
same thing.

Answer `same_assertion: true` only when both sentences commit their author to the same
proposition, so that evidence for one is evidence for the other. A restatement in the abstract,
introduction, results, and conclusion of one finding is the same assertion.

Answer false when the sentences differ in what they assert, even if they share a topic. In
particular they are DIFFERENT assertions when they differ in:
- subject or population (adults vs. adults over 60)
- direction or sign of an effect
- magnitude, threshold, or time period
- modality (what is the case vs. what ought to be done)
- scope (one country vs. globally)

A general statement and a specific instance of it are different assertions. A claim and its
hedged variant are the same assertion only if the hedge does not change what is asserted.

Give a one-sentence `reason`."""


def build_claim_identity_prompt(first: str, second: str) -> dict[str, str]:
    return {
        "system": CLAIM_IDENTITY_SYSTEM,
        "user": f"A: {first}\n\nB: {second}\n\nDo A and B assert the same thing?",
    }
