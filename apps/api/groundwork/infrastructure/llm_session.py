import secrets
import time
from dataclasses import dataclass, field

from groundwork_shared.enums import LlmSlot
from groundwork_shared.llm import LlmEndpoint, configured_endpoint

from groundwork.config import settings

_HINT_TAIL = 4


def key_hint(api_key: str) -> str:
    tail = api_key[-_HINT_TAIL:] if len(api_key) > _HINT_TAIL else ""
    return f"…{tail}" if tail else "…"


@dataclass
class LlmSession:
    slots: dict[LlmSlot, LlmEndpoint] = field(default_factory=dict)
    expires_at: float = 0.0


_sessions: dict[str, LlmSession] = {}


def default_slot(slot: LlmSlot) -> LlmEndpoint:
    return configured_endpoint(
        provider=settings.llm_provider,
        base_url=settings.openai_base_url,
        api_key=settings.openai_api_key,
        model=settings.openai_model if slot is LlmSlot.EXTRACTION else settings.agent_model,
        claude_model=settings.claude_model,
    )


def _sweep(now: float) -> None:
    for sid in [s for s, session in _sessions.items() if session.expires_at <= now]:
        del _sessions[sid]


def _touch(session: LlmSession, now: float) -> None:
    session.expires_at = now + settings.llm_session_ttl_seconds


def configure_slot(session_id: str | None, slot: LlmSlot, config: LlmEndpoint) -> str:
    now = time.monotonic()
    _sweep(now)
    resolved = _lookup(session_id, now)
    if resolved is None:
        session_id = secrets.token_urlsafe(32)
        _sessions[session_id] = LlmSession()
        resolved = (session_id, _sessions[session_id])
    found_id, session = resolved
    session.slots[slot] = config
    _touch(session, now)
    return found_id


def reset_slot(session_id: str | None, slot: LlmSlot) -> bool:
    now = time.monotonic()
    _sweep(now)
    resolved = _lookup(session_id, now)
    if resolved is None:
        return False
    _, session = resolved
    removed = session.slots.pop(slot, None) is not None
    _touch(session, now)
    return removed


def _lookup(session_id: str | None, now: float) -> tuple[str, LlmSession] | None:
    if not session_id:
        return None
    for candidate, session in _sessions.items():
        if secrets.compare_digest(candidate, session_id):
            _touch(session, now)
            return candidate, session
    return None


def get_session(session_id: str | None) -> LlmSession | None:
    now = time.monotonic()
    _sweep(now)
    resolved = _lookup(session_id, now)
    return resolved[1] if resolved else None


def get_slot(session_id: str | None, slot: LlmSlot) -> LlmEndpoint:
    session = get_session(session_id)
    if session is None:
        return default_slot(slot)
    return session.slots.get(slot) or default_slot(slot)


def destroy_session(session_id: str | None) -> bool:
    if not session_id or session_id not in _sessions:
        return False
    del _sessions[session_id]
    return True


def live_endpoints() -> set[LlmEndpoint]:
    _sweep(time.monotonic())
    return {endpoint for session in _sessions.values() for endpoint in session.slots.values()}


def holds_slot(session_id: str | None, slot: LlmSlot) -> bool:
    session = get_session(session_id)
    return session is not None and slot in session.slots
