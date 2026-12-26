import logging
import time

from groundwork_shared.enums import LlmProvider, LlmSlot
from groundwork_shared.llm import (
    INTERACTIVE,
    LlmEndpoint,
    ModelError,
    build_model,
    claude_available,
    describe_failure,
)

from groundwork.config import settings
from groundwork.domain.llm_session import LlmSessionStatus, SlotRequest, SlotStatus
from groundwork.infrastructure.chat_models import release_idle_models
from groundwork.infrastructure.llm_session import (
    LlmSession,
    configure_slot,
    default_slot,
    destroy_session,
    get_session,
    key_hint,
    reset_slot,
)

logger = logging.getLogger(__name__)

_VALIDATION_TIMEOUT_SECONDS = 15.0

MISSING_KEY = "An OpenAI provider requires an API key."


def to_endpoint(request: SlotRequest, held: LlmEndpoint | None = None) -> LlmEndpoint:
    model = request.model.strip()
    if request.provider is LlmProvider.LOCAL:
        return LlmEndpoint(
            provider=LlmProvider.LOCAL, base_url=request.base_url.strip(), model=model
        )
    if request.provider is LlmProvider.CLAUDE:
        return LlmEndpoint(provider=LlmProvider.CLAUDE, model=model or settings.claude_model)
    carried = held.api_key if held and held.provider is LlmProvider.OPENAI else ""
    return LlmEndpoint(
        provider=LlmProvider.OPENAI,
        base_url=settings.openai_override_base_url,
        model=model or settings.openai_override_model,
        api_key=request.api_key.strip() or carried,
    )


def slot_status(endpoint: LlmEndpoint, configured: bool) -> SlotStatus:
    return SlotStatus(
        provider=endpoint.provider,
        base_url=endpoint.base_url,
        model=endpoint.model,
        key_hint=key_hint(endpoint.api_key) if configured and endpoint.api_key else None,
        configured=configured,
    )


def session_status(session: LlmSession | None) -> LlmSessionStatus:
    def _for(slot: LlmSlot) -> SlotStatus:
        endpoint = session.slots.get(slot) if session else None
        return slot_status(endpoint or default_slot(slot), endpoint is not None)

    return LlmSessionStatus(
        extraction=_for(LlmSlot.EXTRACTION),
        workbench=_for(LlmSlot.WORKBENCH),
        openai_default_model=settings.openai_override_model,
        claude_default_model=settings.claude_model,
        claude_available=claude_available(),
        expires_in_seconds=(
            max(0, int(session.expires_at - time.monotonic())) if session else None
        ),
    )


def _rejection(endpoint: LlmEndpoint, exc: Exception) -> str:
    if isinstance(exc, ModelError):
        return describe_failure(exc)
    if endpoint.provider is LlmProvider.LOCAL:
        return (
            f"Could not reach model {endpoint.model!r} at {endpoint.base_url}. "
            "Check the endpoint is running and the model is pulled."
        )
    return f"The provider rejected this key or the model {endpoint.model!r}."


async def verify_endpoint(endpoint: LlmEndpoint) -> str | None:
    model = build_model(endpoint, INTERACTIVE, _VALIDATION_TIMEOUT_SECONDS)
    try:
        await model.verify()
    except Exception as exc:
        logger.warning(
            "llm_slot_rejected provider=%s error=%s", endpoint.provider.value, type(exc).__name__
        )
        return _rejection(endpoint, exc)
    finally:
        await model.close()
    return None


async def apply_slot(
    session_id: str | None, slot: LlmSlot, request: SlotRequest
) -> tuple[str, LlmSessionStatus] | str:
    held = get_session(session_id)
    endpoint = to_endpoint(request, held.slots.get(slot) if held else None)
    if endpoint.provider is LlmProvider.OPENAI and not endpoint.api_key:
        return MISSING_KEY

    error = await verify_endpoint(endpoint)
    if error is not None:
        return error

    resolved_id = configure_slot(session_id, slot, endpoint)
    await release_idle_models()
    return resolved_id, session_status(get_session(resolved_id))


async def clear_slot(session_id: str | None, slot: LlmSlot) -> LlmSessionStatus:
    reset_slot(session_id, slot)
    await release_idle_models()
    return session_status(get_session(session_id))


async def close_session(session_id: str | None) -> None:
    destroy_session(session_id)
    await release_idle_models()
