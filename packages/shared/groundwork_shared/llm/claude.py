import asyncio
import json
import logging
import os
import shutil
import tempfile
from base64 import b64encode
from collections.abc import AsyncGenerator, AsyncIterator
from contextlib import aclosing, asynccontextmanager
from typing import Any
from weakref import WeakKeyDictionary

from pydantic import BaseModel, ValidationError

from groundwork_shared.llm.answers import record_answer
from groundwork_shared.llm.errors import (
    ModelError,
    ModelReplyError,
    ModelTimeoutError,
    ModelUnavailableError,
)
from groundwork_shared.llm.model import LlmMessage, StreamRestart
from groundwork_shared.llm.retry import RetryPolicy
from groundwork_shared.llm.schema import strict_schema

logger = logging.getLogger(__name__)

_BINARY = "claude"
_TIMEOUT_SECONDS = 300.0
_LINE_LIMIT_BYTES = 16 * 1024 * 1024
_STRIPPED_ENV_PREFIXES = ("ANTHROPIC_", "CLAUDE")
_KEPT_ENV = frozenset({"CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN"})
_ISOLATION_FLAGS = (
    "--print",
    "--tools",
    "",
    "--safe-mode",
    "--strict-mcp-config",
    "--no-session-persistence",
    "--output-format",
    "stream-json",
    "--verbose",
)
_IMAGE_FLAGS = ("--input-format", "stream-json")
_PARTIAL_FLAGS = ("--include-partial-messages",)
_SAFEGUARD_FALLBACK = "model_refusal_fallback"
_UNUSABLE_STRUCTURE = "error_max_structured_output_retries"


def claude_available() -> bool:
    return shutil.which(_BINARY) is not None


def _subscription_env() -> dict[str, str]:
    return {
        name: value
        for name, value in os.environ.items()
        if name in _KEPT_ENV or not name.startswith(_STRIPPED_ENV_PREFIXES)
    }


def _joined(messages: list[LlmMessage], role: str) -> str:
    return "\n\n".join(message.content for message in messages if message.role == role)


def _user_input(messages: list[LlmMessage]) -> str:
    text = _joined(messages, "user")
    images = [image for message in messages for image in message.images]
    if not images:
        return text
    pictures = [
        {
            "type": "image",
            "source": {
                "type": "base64",
                "media_type": "image/png",
                "data": b64encode(image).decode(),
            },
        }
        for image in images
    ]
    content = [*pictures, {"type": "text", "text": text}]
    message = {"type": "user", "message": {"role": "user", "content": content}}
    return json.dumps(message) + "\n"


def _failure(result: dict[str, Any]) -> ModelError:
    status = result.get("api_error_status")
    detail = str(result.get("result") or result.get("subtype") or "").strip()
    if status in (401, 403) or "/login" in detail:
        return ModelError("Claude is not logged in on this computer. Run claude and log in.")
    if status == 404:
        return ModelError("Your Claude plan does not offer the selected model.")
    if status == 429:
        return ModelError(f"Your Claude usage limit is reached. {detail}".strip())
    if isinstance(status, int) and status >= 500:
        return ModelUnavailableError("Claude is overloaded. Try again in a moment.")
    return ModelError(f"Claude could not answer. {detail}".strip())


def _text_delta(event: dict[str, Any]) -> str:
    if event.get("type") != "stream_event":
        return ""
    delta = event["event"].get("delta") or {}
    return delta.get("text", "") if delta.get("type") == "text_delta" else ""


class ClaudeChatModel:
    def __init__(self, model: str, retry: RetryPolicy, concurrency: int) -> None:
        self._model = model
        self._retry = retry
        self._concurrency = concurrency
        self._slots: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Semaphore] = (
            WeakKeyDictionary()
        )

    @property
    def reads_images(self) -> bool:
        return True

    def _slot(self) -> asyncio.Semaphore:
        loop = asyncio.get_running_loop()
        return self._slots.setdefault(loop, asyncio.Semaphore(self._concurrency))

    @asynccontextmanager
    async def _process(
        self, messages: list[LlmMessage], flags: tuple[str, ...]
    ) -> AsyncIterator[asyncio.subprocess.Process]:
        binary = shutil.which(_BINARY)
        if binary is None:
            raise ModelError("Claude Code is not installed on this computer.")
        async with self._slot():
            process = await asyncio.create_subprocess_exec(
                binary,
                *_ISOLATION_FLAGS,
                "--model",
                self._model,
                "--system-prompt",
                _joined(messages, "system"),
                *flags,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                cwd=tempfile.gettempdir(),
                env=_subscription_env(),
                limit=_LINE_LIMIT_BYTES,
            )
            try:
                async with asyncio.timeout(_TIMEOUT_SECONDS):
                    yield process
            except TimeoutError as exc:
                raise ModelTimeoutError(
                    "Claude took too long to answer. Try again or pick a faster model."
                ) from exc
            finally:
                if process.returncode is None:
                    process.kill()
                    await process.wait()

    async def _events(
        self, messages: list[LlmMessage], flags: tuple[str, ...]
    ) -> AsyncGenerator[dict[str, Any], None]:
        answered_by = self._model
        if any(message.images for message in messages):
            flags = (*flags, *_IMAGE_FLAGS)
        async with self._process(messages, flags) as process:
            assert process.stdin and process.stdout
            process.stdin.write(_user_input(messages).encode())
            process.stdin.close()
            async for line in process.stdout:
                if not line.startswith(b"{"):
                    continue
                event: dict[str, Any] = json.loads(line)
                if event.get("type") == "assistant":
                    answered_by = event["message"]["model"]
                if event.get("type") == "result":
                    if event.get("is_error") and event.get("subtype") != _UNUSABLE_STRUCTURE:
                        raise _failure(event)
                    record_answer(answered_by)
                    yield event
                    return
                yield event
        raise ModelReplyError("Claude stopped before finishing its answer.")

    async def _run(self, messages: list[LlmMessage], flags: tuple[str, ...]) -> dict[str, Any]:
        result: dict[str, Any] = {}
        async with aclosing(self._events(messages, flags)) as events:
            async for event in events:
                result = event
        return result

    async def complete(
        self,
        messages: list[LlmMessage],
        *,
        temperature: float = 0.1,
        max_tokens: int | None = None,
        json_object: bool = False,
    ) -> str:
        result = await self._retry.run(lambda: self._run(messages, ()))
        return str(result.get("result") or "")

    async def stream_text(
        self, messages: list[LlmMessage], *, temperature: float = 0.2
    ) -> AsyncGenerator[str | StreamRestart, None]:
        async with aclosing(self._events(messages, _PARTIAL_FLAGS)) as events:
            async for event in events:
                if event.get("subtype") == _SAFEGUARD_FALLBACK:
                    yield StreamRestart(
                        f"{event['original_model']} stopped at a safeguard. "
                        f"{event['fallback_model']} is answering instead."
                    )
                elif text := _text_delta(event):
                    yield text

    async def structured[T: BaseModel](
        self, messages: list[LlmMessage], response_model: type[T], *, temperature: float = 0.0
    ) -> T | None:
        flags = ("--json-schema", json.dumps(strict_schema(response_model)))
        result = await self._retry.run(lambda: self._run(messages, flags))
        try:
            return response_model.model_validate(result.get("structured_output"))
        except ValidationError:
            logger.warning("structured_reply_unusable subtype=%s", result.get("subtype"))
            return None

    async def verify(self) -> None:
        await self._run([LlmMessage("system", "Reply briefly."), LlmMessage("user", "ping")], ())

    async def close(self) -> None:
        return None
