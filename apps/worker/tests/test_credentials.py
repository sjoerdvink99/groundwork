import pytest
from groundwork_shared.enums import LlmProvider
from groundwork_worker import credentials, llm
from groundwork_worker.credentials import ExtractionCredentials

_LOCAL = ExtractionCredentials(
    provider=LlmProvider.LOCAL,
    base_url="http://localhost:11434/v1",
    model="llama3.1:8b",
)
_OPENAI = ExtractionCredentials(
    provider=LlmProvider.OPENAI,
    base_url="https://api.openai.com/v1",
    model="gpt-4o-mini",
    api_key="sk-test",
)


@pytest.fixture(autouse=True)
def clean_caches() -> None:
    credentials._cache.clear()
    llm._slot_clients.clear()


def test_env_provider_is_local_when_a_base_url_is_set(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", "http://localhost:11434/v1")
    assert credentials.env_credentials().provider is LlmProvider.LOCAL


def test_env_provider_is_openai_without_a_base_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("OPENAI_BASE_URL", raising=False)
    assert credentials.env_credentials().provider is LlmProvider.OPENAI


def test_env_provider_is_openai_when_pointed_at_openai(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
    assert credentials.env_credentials().provider is LlmProvider.OPENAI


def test_reconfiguring_a_session_is_picked_up(monkeypatch: pytest.MonkeyPatch) -> None:
    served = [_LOCAL, _OPENAI]
    monkeypatch.setattr(credentials, "_fetch", lambda _: served.pop(0))

    assert credentials.resolve("sid").provider is LlmProvider.LOCAL
    credentials._cache.clear()
    assert credentials.resolve("sid").provider is LlmProvider.OPENAI


def test_a_fresh_fetch_is_skipped_inside_the_cache_window(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    def _fetch(session_id: str) -> ExtractionCredentials:
        calls.append(session_id)
        return _LOCAL

    monkeypatch.setattr(credentials, "_fetch", _fetch)
    credentials.resolve("sid")
    credentials.resolve("sid")
    assert calls == ["sid"]


def test_an_unreachable_api_keeps_the_last_known_credentials(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(credentials, "_fetch", lambda _: _OPENAI)
    assert credentials.resolve("sid").provider is LlmProvider.OPENAI

    credentials._cache["sid"] = (0.0, _OPENAI)
    monkeypatch.setattr(credentials, "_fetch", lambda _: None)
    assert credentials.resolve("sid").provider is LlmProvider.OPENAI


def test_backend_provider_follows_the_session_not_the_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", "http://localhost:11434/v1")
    monkeypatch.setattr(credentials, "_fetch", lambda _: _OPENAI)

    backend = llm.get_llm_backend("sid")
    assert backend.provider is LlmProvider.OPENAI
    assert str(backend.client.base_url).rstrip("/") == "https://api.openai.com/v1"


def test_backend_client_is_rebuilt_when_the_slot_changes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(credentials, "_fetch", lambda _: _LOCAL)
    local = llm.get_llm_backend("sid")

    credentials._cache.clear()
    monkeypatch.setattr(credentials, "_fetch", lambda _: _OPENAI)
    openai = llm.get_llm_backend("sid")

    assert local.client is not openai.client
    assert str(local.client.base_url).rstrip("/") == "http://localhost:11434/v1"


def test_swapping_back_reuses_the_original_client(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(credentials, "_fetch", lambda _: _LOCAL)
    first = llm.get_llm_backend("sid")

    credentials._cache.clear()
    monkeypatch.setattr(credentials, "_fetch", lambda _: _OPENAI)
    llm.get_llm_backend("sid")

    credentials._cache.clear()
    monkeypatch.setattr(credentials, "_fetch", lambda _: _LOCAL)
    again = llm.get_llm_backend("sid")

    assert again.client is first.client
    assert again.provider is LlmProvider.LOCAL
