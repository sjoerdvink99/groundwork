import logging
import os
from collections.abc import Callable
from typing import Any

from openai import AsyncOpenAI

from groundwork.config import settings

logger = logging.getLogger(__name__)

_client_cls: type[AsyncOpenAI] = AsyncOpenAI


def observe(fn: Callable | None = None, **_kw: Any) -> Any:
    if fn is not None:
        return fn
    return lambda f: f


def openai_client_class() -> type[AsyncOpenAI]:
    return _client_cls


try:
    if settings.langfuse_public_key and settings.langfuse_secret_key:
        os.environ.setdefault("LANGFUSE_PUBLIC_KEY", settings.langfuse_public_key)
        os.environ.setdefault("LANGFUSE_SECRET_KEY", settings.langfuse_secret_key)
        os.environ.setdefault("LANGFUSE_HOST", settings.langfuse_host)
        import langfuse
        import langfuse.openai

        observe = langfuse.observe  # type: ignore
        _client_cls = langfuse.openai.AsyncOpenAI  # pyright: ignore[reportPrivateImportUsage]

        logger.info("observability_enabled")
except Exception:
    pass
