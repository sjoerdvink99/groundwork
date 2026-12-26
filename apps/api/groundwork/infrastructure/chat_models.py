from contextvars import ContextVar

from groundwork_shared.enums import LlmSlot
from groundwork_shared.llm import INTERACTIVE, ChatModel, LlmEndpoint, ModelPool

from groundwork.infrastructure.llm_session import default_slot, get_slot, live_endpoints

_pool = ModelPool(INTERACTIVE)

active_llm_session_id: ContextVar[str | None] = ContextVar("active_llm_session_id", default=None)


def resolve_slot(slot: LlmSlot) -> LlmEndpoint:
    return get_slot(active_llm_session_id.get(), slot)


def workbench_model() -> ChatModel:
    return _pool.get(resolve_slot(LlmSlot.WORKBENCH))


async def release_idle_models() -> None:
    await _pool.retain({default_slot(LlmSlot.WORKBENCH), *live_endpoints()})
