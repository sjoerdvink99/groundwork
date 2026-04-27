import secrets
import time
from dataclasses import dataclass, field

from groundwork_shared.enums import LlmProvider, LlmSlot

from groundwork.config import settings

_REDACTED = "<redacted>"
_HINT_TAIL = 4


def key_hint(api_key: str) -> str:
    tail = api_key[-_HINT_TAIL:] if len(api_key) > _HINT_TAIL else ""
    return f"…{tail}" if tail else "…"


@dataclass
class SlotConfig:
    provider: LlmProvider
    base_url: str
    model: str
    api_key: str = field(default="", repr=False)

    def __repr__(self) -> str:
        return (
            f"SlotConfig(provider={self.provider.value!r}, base_url={self.base_url!r}, "
            f"model={self.model!r}, api_key={_REDACTED})"
        )

    def __str__(self) -> str:
        return self.__repr__()


@dataclass
class LlmSession:
    slots: dict[LlmSlot, SlotConfig] = field(default_factory=dict)
    expires_at: float = 0.0


_sessions: dict[str, LlmSession] = {}


def default_slot(slot: LlmSlot) -> SlotConfig:
    return SlotConfig(
        provider=LlmProvider.LOCAL,
        base_url=settings.openai_base_url,
        model=settings.openai_model if slot is LlmSlot.EXTRACTION else settings.agent_model,
    )


def _sweep(now: float) -> None:
    for sid in [s for s, session in _sessions.items() if session.expires_at <= now]:
        del _sessions[sid]


def _touch(session: LlmSession, now: float) -> None:
    session.expires_at = now + settings.llm_session_ttl_seconds


def configure_slot(session_id: str | None, slot: LlmSlot, config: SlotConfig) -> str:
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


def get_slot(session_id: str | None, slot: LlmSlot) -> SlotConfig:
    session = get_session(session_id)
    if session is None:
        return default_slot(slot)
    return session.slots.get(slot) or default_slot(slot)


def destroy_session(session_id: str | None) -> bool:
    if not session_id or session_id not in _sessions:
        return False
    del _sessions[session_id]
    return True


def live_session_ids() -> set[str]:
    _sweep(time.monotonic())
    return set(_sessions)
