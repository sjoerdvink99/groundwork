def build_relation_prompt(claim_a: str, claim_b: str) -> dict[str, str]:
    return {
        "system": (
            "You are an expert in argumentation analysis. Classify the relationship between "
            "two claims from different documents. Possible relations:\n"
            "- support: claim_b provides evidence for or strengthens claim_a\n"
            "- replication: claim_b makes essentially the same claim as claim_a\n"
            "- attack: claim_b contradicts or undermines claim_a\n"
            "- refinement: claim_b qualifies, extends, or narrows claim_a\n\n"
            "Only classify if there is a meaningful relation (confidence > 0.6). "
            "Otherwise use low confidence."
        ),
        "user": f"Claim A: {claim_a}\n\nClaim B: {claim_b}\n\nWhat is the relationship?",
    }
