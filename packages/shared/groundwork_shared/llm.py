from groundwork_shared.enums import LlmProvider

OPENAI_HOSTS = ("api.openai.com",)

_REASONING_PREFIXES = ("o1", "o3", "o4", "gpt-5")


def provider_for(base_url: str) -> LlmProvider:
    if not base_url.strip() or any(host in base_url for host in OPENAI_HOSTS):
        return LlmProvider.OPENAI
    return LlmProvider.LOCAL


def is_reasoning_model(model: str) -> bool:
    return model.startswith(_REASONING_PREFIXES)
