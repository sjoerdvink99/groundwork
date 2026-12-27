import asyncio
import json
import stat
from base64 import b64decode
from pathlib import Path
from types import SimpleNamespace
from typing import Any, cast

import pytest
from groundwork_shared.enums import LlmProvider
from groundwork_shared.llm import (
    ClaudeChatModel,
    LlmEndpoint,
    LlmMessage,
    ModelError,
    OpenAIChatModel,
    RetryPolicy,
    StreamRestart,
    count_answers,
    describe_failure,
)
from groundwork_shared.llm.errors import ModelUnavailableError
from openai import AsyncOpenAI
from pydantic import BaseModel

_RETRY = RetryPolicy(attempts=2, initial_backoff_seconds=0.0, retry_timeouts=True)
_MESSAGES = [LlmMessage("system", "Be brief."), LlmMessage("user", "Name a color.")]


class _Label(BaseModel):
    label: str


def _choice(**message: object) -> SimpleNamespace:
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(**message))])


class _FakeClient:
    def __init__(self, *replies: str) -> None:
        self.guided: list[dict[str, Any]] = []
        self.native: list[dict[str, Any]] = []
        pending = list(replies)

        async def create(**kwargs: Any) -> SimpleNamespace:
            self.guided.append(kwargs)
            return _choice(content=pending.pop(0))

        async def parse(**kwargs: Any) -> SimpleNamespace:
            self.native.append(kwargs)
            return _choice(parsed=_Label(label="native"))

        self.chat = SimpleNamespace(completions=SimpleNamespace(create=create))
        self.beta = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(parse=parse)))


def _openai_model(client: _FakeClient, provider: LlmProvider, model: str) -> OpenAIChatModel:
    return OpenAIChatModel(LlmEndpoint(provider, model), cast(AsyncOpenAI, client), _RETRY)


async def test_a_local_model_is_guided_by_the_schema() -> None:
    client = _FakeClient('{"label": "guided"}')
    model = _openai_model(client, LlmProvider.LOCAL, "llama3.1:8b")
    assert await model.structured(_MESSAGES, _Label) == _Label(label="guided")
    assert client.guided[0]["response_format"]["type"] == "json_schema"


async def test_a_malformed_local_reply_is_repaired_once() -> None:
    client = _FakeClient("{}", '{"label": "fixed"}')
    model = _openai_model(client, LlmProvider.LOCAL, "llama3.1:8b")
    assert await model.structured(_MESSAGES, _Label) == _Label(label="fixed")
    hopeless = _openai_model(_FakeClient("{}", "{}"), LlmProvider.LOCAL, "llama3.1:8b")
    assert await hopeless.structured(_MESSAGES, _Label) is None


async def test_openai_parses_natively_with_the_requested_temperature() -> None:
    client = _FakeClient()
    model = _openai_model(client, LlmProvider.OPENAI, "gpt-4o-mini")
    assert await model.structured(_MESSAGES, _Label, temperature=0.4) == _Label(label="native")
    assert client.native[0]["temperature"] == 0.4


async def test_reasoning_models_are_sent_no_temperature() -> None:
    client = _FakeClient()
    await _openai_model(client, LlmProvider.OPENAI, "gpt-5-mini").structured(_MESSAGES, _Label)
    assert "temperature" not in client.native[0]


class _FakeClaude:
    def __init__(self, directory: Path) -> None:
        self._directory = directory

    def replies(self, *events: dict[str, Any]) -> ClaudeChatModel:
        lines = self._directory / "reply"
        lines.write_text("".join(f"{json.dumps(event)}\n" for event in events))
        self._install(f'cat "{lines}"')
        return ClaudeChatModel("claude-test", _RETRY, concurrency=1)

    def hangs(self) -> ClaudeChatModel:
        self._install(f'echo $$ > "{self._directory}/pid"; exec sleep 30')
        return ClaudeChatModel("claude-test", _RETRY, concurrency=1)

    def _install(self, answer: str) -> None:
        binary = self._directory / "claude"
        binary.write_text(
            "#!/bin/sh\n"
            f'printf "%s\\n" "$@" > "{self._directory}/args"\n'
            f'env > "{self._directory}/env"\n'
            f'cat > "{self._directory}/stdin"\n'
            f'echo run >> "{self._directory}/runs"\n'
            f"{answer}\n"
        )
        binary.chmod(binary.stat().st_mode | stat.S_IXUSR)

    def read(self, name: str) -> str:
        return (self._directory / name).read_text()


@pytest.fixture
def claude(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> _FakeClaude:
    monkeypatch.setenv("PATH", f"{tmp_path}:/usr/bin:/bin")
    return _FakeClaude(tmp_path)


def _result(**fields: Any) -> dict[str, Any]:
    return {"type": "result", "subtype": "success", "is_error": False, **fields}


async def test_claude_runs_isolated_on_the_subscription(
    claude: _FakeClaude, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-billed")
    monkeypatch.setenv("CLAUDE_CODE_SESSION_ID", "outer")
    monkeypatch.setenv("CLAUDE_CODE_OAUTH_TOKEN", "own-token")
    model = claude.replies(_result(result="blue"))

    assert await model.complete(_MESSAGES) == "blue"
    assert claude.read("stdin") == "Name a color."
    arguments = claude.read("args").splitlines()
    assert {"--safe-mode", "--strict-mcp-config", "Be brief.", "claude-test"} <= set(arguments)
    environment = claude.read("env")
    assert "sk-ant-billed" not in environment
    assert "CLAUDE_CODE_SESSION_ID" not in environment
    assert "CLAUDE_CODE_OAUTH_TOKEN=own-token" in environment


async def test_claude_returns_validated_structure(claude: _FakeClaude) -> None:
    model = claude.replies(_result(structured_output={"label": "blue"}))
    assert await model.structured(_MESSAGES, _Label) == _Label(label="blue")


async def test_an_unusable_claude_structure_is_no_answer(claude: _FakeClaude) -> None:
    model = claude.replies(_result(is_error=True, subtype="error_max_structured_output_retries"))
    assert await model.structured(_MESSAGES, _Label) is None


def _delta(**fields: str) -> dict[str, Any]:
    return {"type": "stream_event", "event": {"type": "content_block_delta", "delta": fields}}


_FALLBACK = (
    {"type": "assistant", "message": {"model": "claude-test"}},
    {
        "type": "system",
        "subtype": "model_refusal_fallback",
        "original_model": "claude-test",
        "fallback_model": "claude-older",
    },
    {"type": "assistant", "message": {"model": "claude-older"}},
)


async def test_a_safeguard_fallback_restarts_the_stream(claude: _FakeClaude) -> None:
    stopped, fallback, answered = _FALLBACK
    model = claude.replies(
        _delta(type="text_delta", text="dropped"),
        stopped,
        fallback,
        _delta(type="text_delta", text="blue"),
        answered,
        _result(result="blue"),
    )
    pieces = [piece async for piece in model.stream_text(_MESSAGES)]
    assert pieces == [
        "dropped",
        StreamRestart("claude-test stopped at a safeguard. claude-older is answering instead."),
        "blue",
    ]


async def test_answers_are_counted_for_the_model_that_gave_them(claude: _FakeClaude) -> None:
    replaced = claude.replies(*_FALLBACK, _result(structured_output={"label": "blue"}))
    with count_answers() as answers:
        await asyncio.gather(*(replaced.structured(_MESSAGES, _Label) for _ in range(2)))
        local = _openai_model(_FakeClient('{"label": "x"}'), LlmProvider.LOCAL, "llama3.1:8b")
        await local.structured(_MESSAGES, _Label)
    assert answers == {"claude-older": 2, "llama3.1:8b": 1}


async def test_claude_streams_text_only(claude: _FakeClaude) -> None:
    model = claude.replies(
        {"type": "system"},
        _delta(type="thinking_delta", thinking="hmm"),
        _delta(type="text_delta", text="light "),
        _delta(type="text_delta", text="blue"),
        _result(result="light blue"),
    )
    assert [text async for text in model.stream_text(_MESSAGES)] == ["light ", "blue"]


async def test_a_stream_that_ends_early_is_an_error(claude: _FakeClaude) -> None:
    with pytest.raises(ModelError):
        _ = [text async for text in claude.replies({"type": "system"}).stream_text(_MESSAGES)]


@pytest.mark.parametrize(
    ("status", "text", "expected"),
    [
        (None, "Not logged in · Please run /login", "not logged in"),
        (401, "expired", "not logged in"),
        (404, "no such model", "does not offer"),
        (429, "Resets 3pm", "usage limit is reached. Resets 3pm"),
    ],
)
async def test_claude_failures_name_their_cause_and_are_not_retried(
    claude: _FakeClaude, status: int | None, text: str, expected: str
) -> None:
    model = claude.replies(_result(is_error=True, api_error_status=status, result=text))
    with pytest.raises(ModelError) as failure:
        await model.complete(_MESSAGES)
    assert expected in describe_failure(failure.value)
    assert claude.read("runs").count("run") == 1


async def test_an_overloaded_claude_is_retried(claude: _FakeClaude) -> None:
    model = claude.replies(_result(is_error=True, api_error_status=529, result="Overloaded"))
    with pytest.raises(ModelUnavailableError):
        await model.complete(_MESSAGES)
    assert claude.read("runs").count("run") == 2


async def test_a_missing_claude_is_reported(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("PATH", str(tmp_path))
    with pytest.raises(ModelError, match="not installed"):
        await ClaudeChatModel("claude-test", _RETRY, 1).complete(_MESSAGES)


async def test_cancelling_a_call_ends_the_claude_process(
    claude: _FakeClaude, tmp_path: Path
) -> None:
    call = asyncio.create_task(claude.hangs().complete(_MESSAGES))
    while not (tmp_path / "pid").exists() or not claude.read("pid").strip():
        await asyncio.sleep(0.01)
    call.cancel()
    with pytest.raises(asyncio.CancelledError):
        await call
    probe = await asyncio.create_subprocess_exec(
        "/bin/kill", "-0", claude.read("pid").strip(), stderr=asyncio.subprocess.DEVNULL
    )
    assert await probe.wait() != 0


def test_one_claude_model_serves_several_event_loops(claude: _FakeClaude) -> None:
    model = claude.replies(_result(result="blue"))

    async def burst() -> list[str]:
        return await asyncio.gather(*(model.complete(_MESSAGES) for _ in range(3)))

    assert asyncio.run(burst()) == asyncio.run(burst()) == ["blue"] * 3


def test_an_endpoint_never_prints_its_key() -> None:
    assert "sk-secret" not in repr(LlmEndpoint(LlmProvider.OPENAI, "m", api_key="sk-secret"))


_PICTURE = [LlmMessage("system", "Be brief."), LlmMessage("user", "What is this?", (b"png",))]


async def test_claude_receives_an_image_before_the_question(claude: _FakeClaude) -> None:
    model = claude.replies(_result(result="a curve"))

    assert model.reads_images
    assert await model.complete(_PICTURE) == "a curve"
    assert "--input-format" in claude.read("args").splitlines()
    picture, question = json.loads(claude.read("stdin"))["message"]["content"]
    assert b64decode(picture["source"]["data"]) == b"png"
    assert question == {"type": "text", "text": "What is this?"}


async def test_openai_receives_an_image_before_the_question() -> None:
    client = _FakeClient("a curve")
    model = _openai_model(client, LlmProvider.OPENAI, "gpt-4o-mini")

    assert model.reads_images
    await model.complete(_PICTURE)
    picture, question = client.guided[0]["messages"][1]["content"]
    assert picture["image_url"]["url"].startswith("data:image/png;base64,")
    assert question["text"] == "What is this?"


def test_a_local_model_reads_no_images() -> None:
    assert not _openai_model(_FakeClient(), LlmProvider.LOCAL, "llama3.1:8b").reads_images
