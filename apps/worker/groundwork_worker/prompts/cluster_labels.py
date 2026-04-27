def build_cluster_labels_prompt(clusters: list[tuple[int, list[str]]]) -> dict[str, str]:
    blocks = []
    for index, claims in clusters:
        sample = "\n".join(f"  - {claim}" for claim in claims)
        blocks.append(f"Cluster {index}:\n{sample}")
    return {
        "system": (
            "You label thematic clusters of claims drawn from one document corpus. Because every "
            "cluster comes from the same corpus, they share a broad topic — your labels must "
            "capture what makes each cluster DIFFERENT from the others, not what they have in "
            "common. Never reuse the corpus-wide topic as a label.\n\n"
            "Return one entry per cluster with its index and a 3-5 word label. Labels must be "
            "mutually distinguishable: no two may be synonyms or differ only by word order."
        ),
        "user": (
            f"{chr(10).join(blocks)}\n\n"
            "Give each cluster a short label that separates it from the others."
        ),
    }
