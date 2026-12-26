from collections.abc import Callable

import pytest
from groundwork_shared.enums import LlmProvider
from groundwork_shared.llm import LlmEndpoint
from groundwork_worker import credentials, llm

_LOCAL = LlmEndpoint(LlmProvider.LOCAL, "llama3.1:8b", "http://localhost:11434/v1")
_OPENAI = LlmEndpoint(LlmProvider.OPENAI, "gpt-4o-mini", "https://api.openai.com/v1", "sk-test")
_CLAUDE = LlmEndpoint(LlmProvider.CLAUDE, "claude-sonnet-5-6")

Serve = Callable[[LlmEndpoint | None], None]


@pytest.fixture(autouse=True)
def clean_caches(monkeypatch: pytest.MonkeyPatch) -> None:
    credentials._cache.clear()
    llm._pool._models.clear()
    monkeypatch.delenv("LLM_PROVIDER", raising=False)


@pytest.fixture
def serve(monkeypatch: pytest.MonkeyPatch) -> Serve:
    def _serve(endpoint: LlmEndpoint | None) -> None:
        credentials._cache.clear()
        monkeypatch.setattr(credentials, "_fetch", lambda _: endpoint)

    return _serve


@pytest.mark.parametrize(
    ("base_url", "provider"),
    [
        ("http://localhost:11434/v1", LlmProvider.LOCAL),
        ("https://api.openai.com/v1", LlmProvider.OPENAI),
        ("", LlmProvider.OPENAI),
    ],
)
def test_env_provider_follows_the_base_url(
    monkeypatch: pytest.MonkeyPatch, base_url: str, provider: LlmProvider
) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", base_url)
    assert credentials.env_endpoint().provider is provider


def test_env_can_select_claude_while_embeddings_stay_local(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "claude")
    monkeypatch.setenv("OPENAI_BASE_URL", "http://localhost:11434/v1")
    endpoint = credentials.env_endpoint()
    assert endpoint.provider is LlmProvider.CLAUDE
    assert endpoint.base_url == ""


def test_a_reconfigured_session_is_picked_up(serve: Serve) -> None:
    for endpoint in (_LOCAL, _OPENAI, _CLAUDE):
        serve(endpoint)
        assert credentials.resolve("sid") == endpoint


def test_a_fresh_fetch_is_skipped_inside_the_cache_window(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    def _fetch(session_id: str) -> LlmEndpoint:
        calls.append(session_id)
        return _LOCAL

    monkeypatch.setattr(credentials, "_fetch", _fetch)
    credentials.resolve("sid")
    credentials.resolve("sid")
    assert calls == ["sid"]


def test_an_unreachable_api_keeps_the_last_known_endpoint(monkeypatch: pytest.MonkeyPatch) -> None:
    credentials._cache["sid"] = (0.0, _OPENAI)
    monkeypatch.setattr(credentials, "_fetch", lambda _: None)
    assert credentials.resolve("sid") == _OPENAI


def test_an_unreadable_choice_fails_instead_of_using_another_model(serve: Serve) -> None:
    serve(None)
    with pytest.raises(credentials.SessionModelUnavailableError, match="WORKER_INTERNAL_SECRET"):
        credentials.resolve("sid")


def test_swapping_back_reuses_the_original_model(serve: Serve) -> None:
    serve(_LOCAL)
    first = llm.extraction_model("sid")
    serve(_OPENAI)
    assert llm.extraction_model("sid") is not first
    serve(_LOCAL)
    assert llm.extraction_model("sid") is first


def test_a_session_model_also_does_the_reasoning(serve: Serve) -> None:
    serve(_CLAUDE)
    assert llm.reasoning_model("sid") is llm.extraction_model("sid")
