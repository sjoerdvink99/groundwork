from collections.abc import Generator

import pytest
from groundwork.config import settings
from groundwork.infrastructure import llm_session as store
from groundwork_shared.enums import LlmProvider, LlmSlot
from groundwork_shared.llm import LlmEndpoint
from httpx import AsyncClient

_KEY = "sk-test-abcdefghijklmnop7Yc2"
_SECRET = "worker-secret-value"
_URL = "/api/v1/internal/llm-credentials/extraction"


@pytest.fixture(autouse=True)
def clean_sessions() -> Generator[None, None, None]:
    store._sessions.clear()
    yield
    store._sessions.clear()


@pytest.fixture
def secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "llm_provider", LlmProvider.LOCAL)
    monkeypatch.setattr(settings, "worker_internal_secret", _SECRET)


@pytest.fixture
def session_id() -> str:
    return store.configure_slot(
        None,
        LlmSlot.EXTRACTION,
        LlmEndpoint(
            provider=LlmProvider.OPENAI,
            base_url=settings.openai_override_base_url,
            model=settings.openai_override_model,
            api_key=_KEY,
        ),
    )


async def test_redeems_the_key_with_the_shared_secret(
    test_client: AsyncClient, secret: None, session_id: str
) -> None:
    res = await test_client.get(
        _URL, params={"session_id": session_id}, headers={"X-Worker-Secret": _SECRET}
    )
    assert res.status_code == 200
    body = res.json()
    assert body["provider"] == "openai"
    assert body["model"] == settings.openai_override_model
    assert body["api_key"] == _KEY


async def test_wrong_secret_is_indistinguishable_from_missing_route(
    test_client: AsyncClient, secret: None, session_id: str
) -> None:
    res = await test_client.get(
        _URL, params={"session_id": session_id}, headers={"X-Worker-Secret": "wrong"}
    )
    assert res.status_code == 404
    assert _KEY not in res.text


async def test_no_secret_header_is_rejected(
    test_client: AsyncClient, secret: None, session_id: str
) -> None:
    res = await test_client.get(_URL, params={"session_id": session_id})
    assert res.status_code == 404
    assert _KEY not in res.text


async def test_endpoint_is_disabled_when_no_secret_is_configured(
    test_client: AsyncClient, monkeypatch: pytest.MonkeyPatch, session_id: str
) -> None:
    monkeypatch.setattr(settings, "worker_internal_secret", "")
    res = await test_client.get(
        _URL, params={"session_id": session_id}, headers={"X-Worker-Secret": _SECRET}
    )
    assert res.status_code == 404
    assert _KEY not in res.text


async def test_unknown_session_yields_the_env_default(
    test_client: AsyncClient, secret: None
) -> None:
    res = await test_client.get(
        _URL, params={"session_id": "nope"}, headers={"X-Worker-Secret": _SECRET}
    )
    assert res.status_code == 200
    body = res.json()
    assert body["provider"] == "local"
    assert body["model"] == settings.openai_model
    assert body["api_key"] == settings.openai_api_key


async def test_internal_route_is_hidden_from_the_schema(test_client: AsyncClient) -> None:
    schema = (await test_client.get("/openapi.json")).json()
    assert not any(path.startswith("/api/v1/internal") for path in schema["paths"])
