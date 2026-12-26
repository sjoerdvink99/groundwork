import time
from collections.abc import AsyncGenerator, Generator

import pytest
from fastapi import FastAPI
from groundwork.config import settings
from groundwork.deps import LLM_SESSION_COOKIE, get_db
from groundwork.infrastructure import chat_models
from groundwork.infrastructure import llm_session as store
from groundwork.infrastructure.chat_models import (
    active_llm_session_id,
    release_idle_models,
    resolve_slot,
    workbench_model,
)
from groundwork.infrastructure.embeddings import get_embedding_client
from groundwork.repositories.document import DocumentRepository
from groundwork.services import llm_session as service
from groundwork_shared.enums import LlmProvider, LlmSlot
from groundwork_shared.llm import LlmEndpoint
from httpx import ASGITransport, AsyncClient
from starlette.responses import StreamingResponse

_KEY = "sk-test-abcdefghijklmnop7Yc2"
_LOCAL = {"provider": "local", "base_url": "http://localhost:9999/v1", "model": "mistral:7b"}
_OPENAI = {"provider": "openai", "api_key": _KEY}


@pytest.fixture(autouse=True)
def clean_sessions(monkeypatch: pytest.MonkeyPatch) -> Generator[None, None, None]:
    monkeypatch.setattr(settings, "llm_provider", LlmProvider.LOCAL)
    store._sessions.clear()
    active_llm_session_id.set(None)
    yield
    store._sessions.clear()
    active_llm_session_id.set(None)


@pytest.fixture
def stub_documents(
    test_app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> Generator[None, None, None]:
    async def _empty(self: object, corpus_id: object) -> list[object]:
        return []

    async def _no_db() -> AsyncGenerator[None, None]:
        yield None

    monkeypatch.setattr(DocumentRepository, "list_by_corpus", _empty)
    test_app.dependency_overrides[get_db] = _no_db
    yield
    test_app.dependency_overrides.clear()


@pytest.fixture
def accept_all(monkeypatch: pytest.MonkeyPatch) -> None:
    async def _verify(endpoint: LlmEndpoint) -> str | None:
        if endpoint.provider is LlmProvider.OPENAI and endpoint.api_key != _KEY:
            return "The provider rejected this API key."
        return None

    monkeypatch.setattr(service, "verify_endpoint", _verify)


async def _put(client: AsyncClient, slot: str, body: dict):
    return await client.put(f"/api/v1/llm-session/{slot}", json=body)


async def test_status_defaults_to_local_for_both_slots(test_client: AsyncClient) -> None:
    body = (await test_client.get("/api/v1/llm-session")).json()
    for slot in ("extraction", "workbench"):
        assert body[slot]["provider"] == "local"
        assert body[slot]["configured"] is False
        assert body[slot]["key_hint"] is None
    assert body["extraction"]["model"] == settings.openai_model
    assert body["workbench"]["model"] == settings.agent_model


async def test_slots_are_independent(test_client: AsyncClient, accept_all: None) -> None:
    assert (await _put(test_client, "extraction", _LOCAL)).status_code == 200
    body = (await _put(test_client, "workbench", _OPENAI)).json()

    assert body["extraction"]["provider"] == "local"
    assert body["extraction"]["base_url"] == _LOCAL["base_url"]
    assert body["extraction"]["model"] == "mistral:7b"
    assert body["extraction"]["key_hint"] is None

    assert body["workbench"]["provider"] == "openai"
    assert body["workbench"]["model"] == settings.openai_override_model
    assert body["workbench"]["key_hint"] == "…7Yc2"
    assert both_configured(body)


def both_configured(body: dict) -> bool:
    return body["extraction"]["configured"] and body["workbench"]["configured"]


async def test_local_slot_requires_endpoint_and_model(test_client: AsyncClient) -> None:
    assert (await _put(test_client, "extraction", {"provider": "local"})).status_code == 422
    assert (
        await _put(test_client, "extraction", {"provider": "local", "base_url": "http://x/v1"})
    ).status_code == 422


async def test_openai_slot_requires_key(test_client: AsyncClient) -> None:
    res = await _put(test_client, "workbench", {"provider": "openai"})
    assert res.status_code == 400
    assert res.json()["detail"] == service.MISSING_KEY


async def test_openai_slot_takes_an_explicit_model(
    test_client: AsyncClient, accept_all: None
) -> None:
    body = (await _put(test_client, "workbench", {**_OPENAI, "model": "gpt-4.1-mini"})).json()
    assert body["workbench"]["model"] == "gpt-4.1-mini"
    assert body["workbench"]["provider"] == "openai"


async def test_swapping_the_model_keeps_the_held_key(
    test_client: AsyncClient, accept_all: None
) -> None:
    await _put(test_client, "workbench", _OPENAI)
    body = (await _put(test_client, "workbench", {"provider": "openai", "model": "gpt-4o"})).json()

    assert body["workbench"]["model"] == "gpt-4o"
    assert body["workbench"]["key_hint"] == "…7Yc2"
    assert body["workbench"]["configured"] is True


async def test_swapping_to_local_and_back_needs_the_key_again(
    test_client: AsyncClient, accept_all: None
) -> None:
    await _put(test_client, "workbench", _OPENAI)
    await _put(test_client, "workbench", _LOCAL)

    res = await _put(test_client, "workbench", {"provider": "openai"})
    assert res.status_code == 400
    assert res.json()["detail"] == service.MISSING_KEY

    body = (await _put(test_client, "workbench", _OPENAI)).json()
    assert body["workbench"]["provider"] == "openai"
    assert body["workbench"]["key_hint"] == "…7Yc2"


async def test_round_trip_local_openai_local_lands_on_local(
    test_client: AsyncClient, accept_all: None
) -> None:
    await _put(test_client, "extraction", _LOCAL)
    await _put(test_client, "extraction", _OPENAI)
    body = (await _put(test_client, "extraction", _LOCAL)).json()

    assert body["extraction"]["provider"] == "local"
    assert body["extraction"]["model"] == "mistral:7b"
    assert body["extraction"]["base_url"] == _LOCAL["base_url"]
    assert body["extraction"]["key_hint"] is None


async def test_rejected_key_sets_no_cookie(test_client: AsyncClient, accept_all: None) -> None:
    res = await _put(test_client, "workbench", {"provider": "openai", "api_key": "sk-nope"})
    assert res.status_code == 400
    assert "set-cookie" not in res.headers
    assert not store._sessions


async def test_cookie_is_httponly_and_strict(test_client: AsyncClient, accept_all: None) -> None:
    header = (await _put(test_client, "workbench", _OPENAI)).headers["set-cookie"]
    assert header.startswith(f"{LLM_SESSION_COOKIE}=")
    assert "HttpOnly" in header
    assert "SameSite=strict" in header
    assert "Path=/api" in header
    assert "Max-Age" not in header


async def test_key_never_appears_in_any_response(
    test_client: AsyncClient, accept_all: None
) -> None:
    put = await _put(test_client, "workbench", _OPENAI)
    status = await test_client.get("/api/v1/llm-session")
    for res in (put, status):
        assert _KEY not in res.text
        assert _KEY not in str(res.headers)


async def test_reset_one_slot_leaves_the_other(test_client: AsyncClient, accept_all: None) -> None:
    await _put(test_client, "extraction", _LOCAL)
    await _put(test_client, "workbench", _OPENAI)

    body = (await test_client.delete("/api/v1/llm-session/workbench")).json()
    assert body["workbench"]["configured"] is False
    assert body["workbench"]["provider"] == "local"
    assert body["extraction"]["configured"] is True
    assert body["extraction"]["model"] == "mistral:7b"


async def test_delete_session_clears_everything(test_client: AsyncClient, accept_all: None) -> None:
    await _put(test_client, "extraction", _LOCAL)
    body = (await test_client.delete("/api/v1/llm-session")).json()
    assert body["extraction"]["configured"] is False
    assert not store._sessions


async def test_expired_session_is_forgotten(
    test_client: AsyncClient, accept_all: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _put(test_client, "workbench", _OPENAI)
    base = time.monotonic()
    monkeypatch.setattr(
        store.time, "monotonic", lambda: base + settings.llm_session_ttl_seconds + 1
    )
    assert (await test_client.get("/api/v1/llm-session")).json()["workbench"]["configured"] is False
    assert not store._sessions


async def test_idle_timeout_slides_on_use(
    test_client: AsyncClient, accept_all: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _put(test_client, "workbench", _OPENAI)
    base = time.monotonic()
    half = settings.llm_session_ttl_seconds / 2

    monkeypatch.setattr(store.time, "monotonic", lambda: base + half)
    assert (await test_client.get("/api/v1/llm-session")).json()["workbench"]["configured"] is True

    monkeypatch.setattr(store.time, "monotonic", lambda: base + half * 2 + 1)
    assert (await test_client.get("/api/v1/llm-session")).json()["workbench"]["configured"] is True


async def test_workbench_override_does_not_touch_embeddings(accept_all: None) -> None:
    result = await service.apply_slot(None, LlmSlot.WORKBENCH, _request(_OPENAI))
    assert not isinstance(result, str)
    session_id, _ = result

    active_llm_session_id.set(session_id)
    assert resolve_slot(LlmSlot.WORKBENCH).model == settings.openai_override_model
    embeddings = get_embedding_client()
    assert str(embeddings.base_url).rstrip("/") == settings.openai_base_url.rstrip("/")


async def test_extraction_slot_does_not_move_the_workbench(accept_all: None) -> None:
    result = await service.apply_slot(None, LlmSlot.EXTRACTION, _request(_LOCAL))
    assert not isinstance(result, str)
    session_id, _ = result

    active_llm_session_id.set(session_id)
    assert resolve_slot(LlmSlot.EXTRACTION).model == "mistral:7b"
    assert resolve_slot(LlmSlot.WORKBENCH) == store.default_slot(LlmSlot.WORKBENCH)


async def test_estimate_follows_the_extraction_slot(
    test_client: AsyncClient, accept_all: None, stub_documents: None
) -> None:
    corpus = "00000000-0000-0000-0000-000000000001"

    before = (await test_client.get(f"/api/v1/corpora/{corpus}/extraction-estimate")).json()
    assert before["provider"] == "local"
    assert before["model"] == settings.openai_model

    await _put(test_client, "extraction", _OPENAI)

    after = (await test_client.get(f"/api/v1/corpora/{corpus}/extraction-estimate")).json()
    assert after["provider"] == "openai"
    assert after["model"] == settings.openai_override_model


async def test_estimate_ignores_the_workbench_slot(
    test_client: AsyncClient, accept_all: None, stub_documents: None
) -> None:
    corpus = "00000000-0000-0000-0000-000000000001"
    await _put(test_client, "workbench", _OPENAI)

    estimate = (await test_client.get(f"/api/v1/corpora/{corpus}/extraction-estimate")).json()
    assert estimate["provider"] == "local"
    assert estimate["model"] == settings.openai_model


async def test_slot_config_repr_redacts_key() -> None:
    config = LlmEndpoint(
        provider=LlmProvider.OPENAI, base_url="https://api.openai.com/v1", model="m", api_key=_KEY
    )
    assert _KEY not in repr(config)
    assert _KEY not in str(config)


async def test_context_survives_into_streaming_response(
    test_app: FastAPI, accept_all: None
) -> None:
    result = await service.apply_slot(None, LlmSlot.WORKBENCH, _request(_OPENAI))
    assert not isinstance(result, str)
    session_id, _ = result

    @test_app.get("/api/v1/_probe")
    async def probe() -> StreamingResponse:
        async def _generate() -> AsyncGenerator[str, None]:
            yield resolve_slot(LlmSlot.WORKBENCH).model

        return StreamingResponse(_generate(), media_type="text/event-stream")

    transport = ASGITransport(app=test_app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        client.cookies.set(LLM_SESSION_COOKIE, session_id)
        assert (await client.get("/api/v1/_probe")).text == settings.openai_override_model

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.get("/api/v1/_probe")).text == settings.agent_model


async def test_a_cleared_key_leaves_no_client_behind(accept_all: None) -> None:
    result = await service.apply_slot(None, LlmSlot.WORKBENCH, _request(_OPENAI))
    assert not isinstance(result, str)
    session_id, _ = result
    active_llm_session_id.set(session_id)
    held = workbench_model()
    await release_idle_models()
    assert workbench_model() is held

    await service.clear_slot(session_id, LlmSlot.WORKBENCH)
    assert all(endpoint.api_key != _KEY for endpoint in chat_models._pool._models)


async def test_claude_slot_needs_no_key_and_has_a_default_model(
    test_client: AsyncClient, accept_all: None
) -> None:
    body = (await _put(test_client, "extraction", {"provider": "claude"})).json()
    assert body["extraction"]["provider"] == "claude"
    assert body["extraction"]["model"] == settings.claude_model
    assert body["extraction"]["key_hint"] is None


async def test_a_model_name_cannot_smuggle_a_flag(test_client: AsyncClient) -> None:
    res = await _put(test_client, "workbench", {"provider": "claude", "model": "--add-dir=/"})
    assert res.status_code == 422


async def test_the_server_default_can_be_claude(
    test_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "llm_provider", LlmProvider.CLAUDE)
    body = (await test_client.get("/api/v1/llm-session")).json()
    for slot in ("extraction", "workbench"):
        assert body[slot]["provider"] == "claude"
        assert body[slot]["model"] == settings.claude_model
        assert body[slot]["configured"] is False


async def test_a_default_openai_key_is_never_hinted(
    test_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "llm_provider", LlmProvider.OPENAI)
    monkeypatch.setattr(settings, "openai_api_key", _KEY)
    body = (await test_client.get("/api/v1/llm-session")).json()
    assert body["workbench"]["provider"] == "openai"
    assert body["workbench"]["key_hint"] is None


def _request(body: dict):
    from groundwork.domain.llm_session import SlotRequest

    return SlotRequest(**body)
