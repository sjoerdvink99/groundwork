import json
import logging
import os
import time
from dataclasses import dataclass, field
from urllib import error, parse, request

from groundwork_shared.enums import LlmProvider
from groundwork_shared.llm import provider_for

from groundwork_worker.config import get_config

logger = logging.getLogger(__name__)

_REDACTED = "<redacted>"
_TIMEOUT_SECONDS = 10
_CACHE_TTL_SECONDS = 30.0


@dataclass(frozen=True)
class ExtractionCredentials:
    provider: LlmProvider
    base_url: str
    model: str
    api_key: str = field(default="", repr=False)

    def __repr__(self) -> str:
        return (
            f"ExtractionCredentials(provider={self.provider.value!r}, "
            f"base_url={self.base_url!r}, model={self.model!r}, api_key={_REDACTED})"
        )

    def __str__(self) -> str:
        return self.__repr__()


_cache: dict[str, tuple[float, ExtractionCredentials]] = {}


def env_credentials() -> ExtractionCredentials:
    base_url = os.getenv("OPENAI_BASE_URL", "")
    return ExtractionCredentials(
        provider=provider_for(base_url),
        base_url=base_url,
        model=get_config().model,
        api_key=os.getenv("OPENAI_API_KEY", ""),
    )


def _fetch(session_id: str) -> ExtractionCredentials | None:
    secret = os.getenv("WORKER_INTERNAL_SECRET", "")
    api_url = os.getenv("API_INTERNAL_URL", "")
    if not secret or not api_url:
        return None

    query = parse.urlencode({"session_id": session_id})
    url = f"{api_url.rstrip('/')}/api/v1/internal/llm-credentials/extraction?{query}"
    req = request.Request(url, headers={"X-Worker-Secret": secret})
    try:
        with request.urlopen(req, timeout=_TIMEOUT_SECONDS) as response:
            payload = json.load(response)
    except (error.URLError, OSError, ValueError) as exc:
        logger.warning("extraction_credentials_unavailable error=%s", type(exc).__name__)
        return None

    base_url = payload.get("base_url", "")
    raw_provider = payload.get("provider", "")
    return ExtractionCredentials(
        provider=(
            LlmProvider(raw_provider)
            if raw_provider in set(LlmProvider)
            else provider_for(base_url)
        ),
        base_url=base_url,
        model=payload.get("model", ""),
        api_key=payload.get("api_key", ""),
    )


def resolve(session_id: str | None) -> ExtractionCredentials:
    if not session_id:
        return env_credentials()

    now = time.monotonic()
    cached = _cache.get(session_id)
    if cached is not None and now < cached[0]:
        return cached[1]

    fetched = _fetch(session_id)
    if fetched is None or not fetched.model:
        return cached[1] if cached else env_credentials()

    _cache[session_id] = (now + _CACHE_TTL_SECONDS, fetched)
    return fetched
