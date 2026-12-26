import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from groundwork_shared.llm.errors import RETRYABLE_MODEL_ERRORS, TIMEOUT_ERRORS

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class RetryPolicy:
    attempts: int
    initial_backoff_seconds: float
    retry_timeouts: bool

    async def run[T](self, operation: Callable[[], Awaitable[T]]) -> T:
        delay = self.initial_backoff_seconds
        for attempt in range(1, self.attempts):
            try:
                return await operation()
            except RETRYABLE_MODEL_ERRORS as exc:
                if isinstance(exc, TIMEOUT_ERRORS) and not self.retry_timeouts:
                    raise
                logger.warning("llm_retry attempt=%d error=%s", attempt, type(exc).__name__)
                await asyncio.sleep(delay)
                delay *= 2
        return await operation()


INTERACTIVE = RetryPolicy(attempts=3, initial_backoff_seconds=1.0, retry_timeouts=False)
BATCH = RetryPolicy(attempts=4, initial_backoff_seconds=2.0, retry_timeouts=True)
