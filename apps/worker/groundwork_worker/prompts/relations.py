def build_relation_prompt(claim_a: str, claim_b: str) -> dict[str, str]:
    return {
        "system": (
            "You are an expert in argumentation analysis. Decide how claim B, from one document, "
            "bears on claim A, from another document. Possible relations:\n"
            "- support: if claim B is true, claim A is more likely to be true\n"
            "- replication: claim B makes essentially the same claim as claim A\n"
            "- attack: if claim B is true, claim A is less likely to be true, or holds less widely "
            "than it says\n"
            "- refinement: claim B narrows claim A or adds a condition to it\n\n"
            "The claims can be about different members of one class, such as two drugs with the "
            "same target. They are related when a result for one is a reason to believe or doubt "
            "the claim about the other. Two claims that only share a topic are unrelated, and most "
            "pairs are. For an unrelated pair return null as relation_type.\n\n"
            "In reasoning, say in one sentence why claim B changes what a reader should think of "
            "claim A. If you cannot, the pair is unrelated. Use a confidence above 0.6 only when "
            "the relation is clear."
        ),
        "user": f"Claim A: {claim_a}\n\nClaim B: {claim_b}\n\nHow does claim B bear on claim A?",
    }
