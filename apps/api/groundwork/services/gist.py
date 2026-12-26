from groundwork.agents.gist import summarize_cluster
from groundwork.infrastructure.chat_models import workbench_model


async def summarize_group(label: str, texts: list[str]) -> str:
    return await summarize_cluster(label, texts, workbench_model())
