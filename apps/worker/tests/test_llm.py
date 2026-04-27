import json
from types import SimpleNamespace

import pytest
from groundwork_shared.enums import LlmProvider
from groundwork_worker.llm import LlmBackend, _grammar_schema, structured_completion
from groundwork_worker.prompts.schemas import ToulminExtractionOutput
from pydantic import BaseModel


class _Label(BaseModel):
    label: str


def _choice(**message: object) -> SimpleNamespace:
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(**message))])


class _FakeClient:
    def __init__(self) -> None:
        self.guided_calls: list[dict] = []
        self.native_calls: list[dict] = []

        async def create(**kwargs: object) -> SimpleNamespace:
            self.guided_calls.append(kwargs)
            return _choice(content=json.dumps({"label": "guided"}))

        async def parse(**kwargs: object) -> SimpleNamespace:
            self.native_calls.append(kwargs)
            return _choice(parsed=_Label(label="native"))

        self.chat = SimpleNamespace(completions=SimpleNamespace(create=create))
        self.beta = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(parse=parse)))


async def _run(provider: LlmProvider, model: str = "gpt-4o-mini") -> tuple[_Label, _FakeClient]:
    client = _FakeClient()
    backend = LlmBackend(client=client, provider=provider)  # type: ignore[arg-type]
    result = await structured_completion(backend, model, [], _Label, temperature=0.4)
    assert result is not None
    return result, client


async def test_local_backend_uses_the_guided_json_schema_path() -> None:
    result, client = await _run(LlmProvider.LOCAL, "llama3.1:8b")
    assert result.label == "guided"
    assert not client.native_calls
    assert client.guided_calls[0]["response_format"]["type"] == "json_schema"


async def test_openai_backend_uses_native_parsing_even_on_a_local_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", "http://localhost:11434/v1")
    result, client = await _run(LlmProvider.OPENAI)
    assert result.label == "native"
    assert not client.guided_calls
    assert client.native_calls[0]["temperature"] == 0.4


async def test_local_backend_stays_guided_on_an_openai_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("OPENAI_BASE_URL", raising=False)
    result, client = await _run(LlmProvider.LOCAL, "llama3.1:8b")
    assert result.label == "guided"
    assert not client.native_calls


async def test_reasoning_models_are_sent_no_temperature() -> None:
    _, client = await _run(LlmProvider.OPENAI, "gpt-5-mini")
    assert "temperature" not in client.native_calls[0]


def _resolve(schema, node):
    if "$ref" in node:
        name = node["$ref"].split("/")[-1]
        return schema["$defs"][name]
    return node


def test_grammar_schema_requires_all_top_level_keys():
    schema = _grammar_schema(ToulminExtractionOutput)
    assert set(schema["required"]) == set(schema["properties"].keys())
    assert schema["additionalProperties"] is False


def test_grammar_schema_requires_fields_inside_the_arguments_array():
    schema = _grammar_schema(ToulminExtractionOutput)
    argument = _resolve(schema, schema["properties"]["arguments"]["items"])
    assert set(argument["required"]) == set(argument["properties"].keys())
    assert argument["additionalProperties"] is False


def test_grammar_schema_requires_nested_component_fields():
    schema = _grammar_schema(ToulminExtractionOutput)
    argument = _resolve(schema, schema["properties"]["arguments"]["items"])
    claim = _resolve(schema, argument["properties"]["claim"])
    assert "claim_type" in claim["required"]
    assert "text" in claim["required"]
    assert "quote" in claim["required"]


def test_grammar_schema_keeps_nullable_optionals():
    schema = _grammar_schema(ToulminExtractionOutput)
    scope = schema["properties"]["temporal_scope"]
    assert "anyOf" in scope
    assert {"type": "null"} in scope["anyOf"]


def test_grammar_schema_makes_an_inferred_warrant_quote_nullable_but_required():
    schema = _grammar_schema(ToulminExtractionOutput)
    argument = _resolve(schema, schema["properties"]["arguments"]["items"])
    warrant = next(
        _resolve(schema, option)
        for option in argument["properties"]["warrant"]["anyOf"]
        if option.get("$ref")
    )
    assert "quote" in warrant["required"]
    assert {"type": "null"} in warrant["properties"]["quote"]["anyOf"]
