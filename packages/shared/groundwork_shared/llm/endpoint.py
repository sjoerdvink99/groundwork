from dataclasses import dataclass, field

from groundwork_shared.enums import LlmProvider

_OPENAI_HOSTS = ("api.openai.com",)


@dataclass(frozen=True)
class LlmEndpoint:
    provider: LlmProvider
    model: str
    base_url: str = ""
    api_key: str = field(default="", repr=False)


def _provider_for(base_url: str) -> LlmProvider:
    if not base_url.strip() or any(host in base_url for host in _OPENAI_HOSTS):
        return LlmProvider.OPENAI
    return LlmProvider.LOCAL


def configured_endpoint(
    *,
    provider: str,
    base_url: str,
    api_key: str,
    model: str,
    claude_model: str,
) -> LlmEndpoint:
    chosen = LlmProvider(provider) if provider else _provider_for(base_url)
    if chosen is LlmProvider.CLAUDE:
        return LlmEndpoint(provider=chosen, model=claude_model)
    return LlmEndpoint(provider=chosen, model=model, base_url=base_url, api_key=api_key)
