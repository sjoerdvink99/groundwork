from typing import Any

from groundwork.agents.context import OperationContext
from groundwork.agents.handles import HandleTable, load_arguments
from groundwork.repositories.models import ArgumentModel
from groundwork.services.search import semantic_search

_ADVERSARIAL_PREFIX = "counter-argument challenge rebuttal opposing: "
_ADVERSARIAL_LIMIT = 8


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
    counters = await load_arguments(new_ids, ctx.session)
    return [c for c in counters if c.claims]


def counter_rows(counters: list[ArgumentModel], table: HandleTable) -> list[dict[str, Any]]:
    return [
        {
            "argument_id": str(c.id),
            "handle": table.tag_for(c.id) or "",
            "claim_text": c.claims[0].text,
        }
        for c in counters
    ]
