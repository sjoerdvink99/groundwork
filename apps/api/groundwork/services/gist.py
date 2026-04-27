from groundwork.agents.gist import summarize_cluster
from groundwork.llm.openai_provider import get_provider


async def summarize_group(label: str, texts: list[str]) -> str:
    return await summarize_cluster(label, texts, get_provider())
