import logging
from collections.abc import Sequence

from groundwork.llm.provider import LLMProvider
from groundwork.llm.types import LlmMessage

logger = logging.getLogger(__name__)

_MAX_TEXTS = 24
_TEXT_LIMIT = 300
_GIST_LIMIT = 140

_SYSTEM = (
    "You label clusters on an analyst's map of argument components. Given the components in one "
    "cluster, answer with a single sentence of at most 16 words saying what they are collectively "
    "about. Name the shared subject matter, never the component kinds, never how many there are. "
    "Output that sentence only: no preamble, no quotes, no bullets, no markdown."
)


def clean_gist(raw: str) -> str:
    for line in raw.splitlines():
        text = line.strip().lstrip("-*•").strip().strip("\"'“”").strip()
        if text:
            return text[:_GIST_LIMIT]
    return ""


def _user_turn(label: str, texts: Sequence[str]) -> str:
    listed = "\n".join(
        f"- {text.strip()[:_TEXT_LIMIT]}" for text in texts[:_MAX_TEXTS] if text.strip()
    )
    named = f'The analyst called this cluster "{label.strip()}".\n' if label.strip() else ""
    return f"{named}COMPONENTS:\n{listed}\n\nOne sentence, at most 16 words:"


async def summarize_cluster(label: str, texts: Sequence[str], provider: LLMProvider) -> str:
    messages = [
        LlmMessage(role="system", content=_SYSTEM),
        LlmMessage(role="user", content=_user_turn(label, texts)),
    ]
    try:
        resp = await provider.complete_with_tools(messages, [], temperature=0.0, max_tokens=60)
    except Exception as exc:
        logger.warning("gist_failed error=%s", exc)
        return ""
    return clean_gist(resp.content)
