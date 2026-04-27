import logging
import time

from groundwork_shared.enums import LlmProvider, LlmSlot

from groundwork.config import settings
from groundwork.domain.llm_session import LlmSessionStatus, SlotRequest, SlotStatus
from groundwork.infrastructure.llm_session import (
    LlmSession,
    SlotConfig,
    configure_slot,
    default_slot,
    destroy_session,
    get_session,
    key_hint,
    reset_slot,
)
from groundwork.infrastructure.observability import AsyncOpenAI
from groundwork.infrastructure.openai import drop_slot_client, prune_slot_clients
from groundwork.llm.openai_provider import sampling_params

logger = logging.getLogger(__name__)

_VALIDATION_TIMEOUT_SECONDS = 15.0


MISSING_KEY = "An OpenAI provider requires an API key."


def to_config(request: SlotRequest, held: SlotConfig | None = None) -> SlotConfig:
    if request.provider is LlmProvider.LOCAL:
        return SlotConfig(
            provider=LlmProvider.LOCAL,
            base_url=request.base_url.strip(),
            model=request.model.strip(),
        )
    carried = held.api_key if held and held.provider is LlmProvider.OPENAI else ""
    return SlotConfig(
        provider=LlmProvider.OPENAI,
        base_url=settings.openai_override_base_url,
        model=request.model.strip() or settings.openai_override_model,
        api_key=request.api_key.strip() or carried,
    )


def slot_status(config: SlotConfig, configured: bool) -> SlotStatus:
    return SlotStatus(
        provider=config.provider,
        base_url=config.base_url,
        model=config.model,
        key_hint=key_hint(config.api_key) if config.api_key else None,
        configured=configured,
    )


def session_status(session: LlmSession | None) -> LlmSessionStatus:
    def _for(slot: LlmSlot) -> SlotStatus:
        config = session.slots.get(slot) if session else None
        return slot_status(config or default_slot(slot), config is not None)

    return LlmSessionStatus(
        extraction=_for(LlmSlot.EXTRACTION),
        workbench=_for(LlmSlot.WORKBENCH),
        openai_default_model=settings.openai_override_model,
        expires_in_seconds=(
            max(0, int(session.expires_at - time.monotonic())) if session else None
        ),
    )


async def _probe(client: AsyncOpenAI, config: SlotConfig) -> str | None:
    try:
        await client.models.retrieve(config.model)
        return None
    except Exception as exc:
        logger.info(
            "llm_slot_listing_unavailable provider=%s error=%s",
            config.provider.value,
            type(exc).__name__,
        )

    try:
        await client.chat.completions.create(
            model=config.model,
            messages=[{"role": "user", "content": "ping"}],
            **sampling_params(config.model, 0.0, max_tokens=1),
        )
        return None
    except Exception as exc:
        logger.warning(
            "llm_slot_rejected provider=%s error=%s", config.provider.value, type(exc).__name__
        )
        if config.provider is LlmProvider.LOCAL:
            return (
                f"Could not reach model {config.model!r} at {config.base_url}. "
                "Check the endpoint is running and the model is pulled."
            )
        return f"The provider rejected this key or the model {config.model!r}."


async def verify_config(config: SlotConfig) -> str | None:
    client = AsyncOpenAI(
        api_key=config.api_key or "ollama",
        base_url=config.base_url or None,
        timeout=_VALIDATION_TIMEOUT_SECONDS,
        max_retries=0,
    )
    try:
        return await _probe(client, config)
    finally:
        await client.close()


async def apply_slot(
    session_id: str | None, slot: LlmSlot, request: SlotRequest
) -> tuple[str, LlmSessionStatus] | str:
    held = get_session(session_id)
    config = to_config(request, held.slots.get(slot) if held else None)
    if config.provider is LlmProvider.OPENAI and not config.api_key:
        return MISSING_KEY

    error = await verify_config(config)
    if error is not None:
        return error

    if session_id:
        await drop_slot_client(session_id, slot)
    resolved_id = configure_slot(session_id, slot, config)
    return resolved_id, session_status(get_session(resolved_id))


async def clear_slot(session_id: str | None, slot: LlmSlot) -> LlmSessionStatus:
    if session_id:
        await drop_slot_client(session_id, slot)
    reset_slot(session_id, slot)
    return session_status(get_session(session_id))


async def close_session(session_id: str | None) -> None:
    destroy_session(session_id)
    await prune_slot_clients()
