import importlib
import os

from groundwork.config import settings


def trace_model_calls() -> None:
    if not settings.langfuse_public_key:
        return
    os.environ.setdefault("LANGFUSE_PUBLIC_KEY", settings.langfuse_public_key)
    os.environ.setdefault("LANGFUSE_SECRET_KEY", settings.langfuse_secret_key)
    os.environ.setdefault("LANGFUSE_HOST", settings.langfuse_host)
    importlib.import_module("langfuse.openai")
