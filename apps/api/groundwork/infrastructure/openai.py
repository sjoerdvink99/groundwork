from contextvars import ContextVar

import httpx
from groundwork_shared.enums import LlmSlot
from openai import AsyncOpenAI

from groundwork.config import settings
from groundwork.infrastructure.llm_session import (
    SlotConfig,
    default_slot,
    get_session,
    live_session_ids,
)

_TIMEOUT = httpx.Timeout(300.0, connect=10.0)

_client: AsyncOpenAI | None = None
_slot_clients: dict[tuple[str, LlmSlot], AsyncOpenAI] = {}

active_llm_session_id: ContextVar[str | None] = ContextVar("active_llm_session_id", default=None)


def _build_client(api_key: str, base_url: str) -> AsyncOpenAI:
    return AsyncOpenAI(
        api_key=api_key or "ollama",
        base_url=base_url or None,
        timeout=_TIMEOUT,
        max_retries=0,
    )


def get_openai_client() -> AsyncOpenAI:
    global _client
    if _client is None:
        _client = _build_client(settings.openai_api_key, settings.openai_base_url)
    return _client


def _configured_slot(slot: LlmSlot) -> tuple[str, SlotConfig] | None:
    session_id = active_llm_session_id.get()
    session = get_session(session_id)
    if session_id is None or session is None:
        return None
    config = session.slots.get(slot)
    return (session_id, config) if config else None


def resolve_slot(slot: LlmSlot) -> SlotConfig:
    configured = _configured_slot(slot)
    return configured[1] if configured else default_slot(slot)


def workbench_model() -> str:
    return resolve_slot(LlmSlot.WORKBENCH).model


async def get_chat_client(slot: LlmSlot = LlmSlot.WORKBENCH) -> AsyncOpenAI:
    await prune_slot_clients()
    configured = _configured_slot(slot)
    if configured is None:
        return get_openai_client()

    session_id, config = configured
    cache_key = (session_id, slot)
    if cache_key not in _slot_clients:
        _slot_clients[cache_key] = _build_client(config.api_key, config.base_url)
    return _slot_clients[cache_key]


async def prune_slot_clients() -> None:
    live = live_session_ids()
    for key in [k for k in _slot_clients if k[0] not in live]:
        await _close(key)


async def drop_slot_client(session_id: str, slot: LlmSlot) -> None:
    await _close((session_id, slot))


async def _close(key: tuple[str, LlmSlot]) -> None:
    client = _slot_clients.pop(key, None)
    if client is not None:
        await client.close()
