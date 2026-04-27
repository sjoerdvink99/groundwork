import uuid
from types import SimpleNamespace
from typing import Any, cast

from groundwork.agents.handles import build_handle_table, validate_handles
from groundwork.repositories.models import ArgumentModel


def _model(**kwargs: object) -> ArgumentModel:
    return cast(ArgumentModel, SimpleNamespace(**kwargs))


def _component(text: str, **kwargs: object) -> Any:
    return SimpleNamespace(id=uuid.uuid4(), text=text, **kwargs)


def _argument() -> ArgumentModel:
    return _model(
        id=uuid.uuid4(),
        segment=SimpleNamespace(text="span"),
        claims=[_component("The claim", claim_type="empirical")],
        qualifiers=[_component("usually", strength="moderate")],
        grounds=[
            _component("Ground one", grounds_type="statistical"),
            _component("Ground two", grounds_type="observational"),
        ],
        warrants=[_component("Because X implies Y", warrant_type="causal")],
        backings=[_component("Backing study", source="same_doc")],
        rebuttals=[_component("But Z", rebuttal_type="rebutting", addressed="no")],
    )


def test_handle_table_assigns_component_handles():
    arg = _argument()
    table = build_handle_table([arg])

    assert "A1" in table.handles
    assert "A1.C" in table.handles
    assert "A1.Q" in table.handles
    assert "A1.G1" in table.handles
    assert "A1.G2" in table.handles
    assert "A1.W" in table.handles
    assert "A1.B1" in table.handles
    assert "A1.R1" in table.handles


def test_handle_maps_to_component_id():
    arg = _argument()
    table = build_handle_table([arg])

    assert table.handles["A1.W"].component_id == arg.warrants[0].id
    assert table.handles["A1.C"].component_id == arg.claims[0].id
    assert table.handles["A1"].component_id is None
    assert table.handles["A1.W"].component_type == "warrant"


def test_tag_for_returns_argument_tag():
    arg = _argument()
    table = build_handle_table([arg])
    assert table.tag_for(arg.id) == "A1"
    assert table.tag_for(uuid.uuid4()) is None


def test_numbers_are_per_argument():
    a, b = _argument(), _argument()
    table = build_handle_table([a, b])
    assert table.handles["A1.W"].number == 1
    assert table.handles["A2.W"].number == 2


def test_validate_handles_keeps_valid_drops_invalid():
    arg = _argument()
    table = build_handle_table([arg])
    text = "Strong claim [A1.C] rests on a warrant [A1.W], but [A9.Z] is fabricated and [A1] holds."
    cited = validate_handles(text, table)
    handles = [c.handle for c in cited]
    assert handles == ["A1.C", "A1.W", "A1"]


def test_validate_handles_is_case_insensitive_and_deduped():
    arg = _argument()
    table = build_handle_table([arg])
    cited = validate_handles("[a1.w] and again [A1.W]", table)
    assert [c.handle for c in cited] == ["A1.W"]


def test_to_payload_shape():
    arg = _argument()
    table = build_handle_table([arg])
    payload = table.to_payload()
    entry = next(p for p in payload if p["handle"] == "A1.W")
    assert entry["component_id"] == str(arg.warrants[0].id)
    assert entry["number"] == 1
    assert entry["component_type"] == "warrant"
