import json
import logging
import os
import time
from urllib import error, parse, request

from groundwork_shared.enums import LlmProvider
from groundwork_shared.llm import LlmEndpoint, ModelError, configured_endpoint

from groundwork_worker.config import get_config

logger = logging.getLogger(__name__)

_TIMEOUT_SECONDS = 10
_CACHE_TTL_SECONDS = 30.0

_cache: dict[str, tuple[float, LlmEndpoint]] = {}


class SessionModelUnavailableError(ModelError):
    pass


def env_endpoint(model: str | None = None) -> LlmEndpoint:
    config = get_config()
    return configured_endpoint(
        provider=os.getenv("LLM_PROVIDER", ""),
        base_url=os.getenv("OPENAI_BASE_URL", ""),
        api_key=os.getenv("OPENAI_API_KEY", ""),
        model=model or config.model,
        claude_model=config.claude_model,
    )


def _fetch(session_id: str) -> LlmEndpoint | None:
    secret = os.getenv("WORKER_INTERNAL_SECRET", "")
    api_url = os.getenv("API_INTERNAL_URL", "")
    if not secret or not api_url:
        logger.warning("extraction_credentials_unconfigured")
        return None

    query = parse.urlencode({"session_id": session_id})
    url = f"{api_url.rstrip('/')}/api/v1/internal/llm-credentials/extraction?{query}"
    req = request.Request(url, headers={"X-Worker-Secret": secret})
    try:
        with request.urlopen(req, timeout=_TIMEOUT_SECONDS) as response:
            payload = json.load(response)
        return LlmEndpoint(
            provider=LlmProvider(payload["provider"]),
            base_url=payload["base_url"],
            model=payload["model"],
            api_key=payload["api_key"],
        )
    except (error.URLError, OSError, ValueError, KeyError) as exc:
        logger.warning("extraction_credentials_unavailable error=%s", type(exc).__name__)
        return None


def resolve(session_id: str) -> LlmEndpoint:
    now = time.monotonic()
    cached = _cache.get(session_id)
    if cached is not None and now < cached[0]:
        return cached[1]

    fetched = _fetch(session_id)
    if fetched is None:
        if cached is not None:
            return cached[1]
        raise SessionModelUnavailableError(
            "The worker could not read the extraction model chosen in the app. "
            "Set WORKER_INTERNAL_SECRET and API_INTERNAL_URL in .env and restart."
        )

    _cache[session_id] = (now + _CACHE_TTL_SECONDS, fetched)
    return fetched
