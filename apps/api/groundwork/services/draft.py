from groundwork.agents.draft import draft_component
from groundwork.domain.draft import DraftRequest
from groundwork.llm.openai_provider import get_provider


async def draft_authored_component(request: DraftRequest) -> str:
    context = [(item.kind, item.text) for item in request.context]
    return await draft_component(request.kind, request.seed, context, get_provider())
