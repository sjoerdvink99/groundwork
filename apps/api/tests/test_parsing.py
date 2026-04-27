from groundwork.agents.parsing import extract_json_array

_WELL_FORMED = '[{"i":1,"stance":"support","confidence":0.9,"rationale":"backs it"}]'


def test_parses_a_well_formed_array():
    parsed = extract_json_array(f"here you go:\n{_WELL_FORMED}\nthanks")
    assert parsed is not None
    assert parsed[0]["stance"] == "support"


def test_salvages_objects_from_an_array_truncated_mid_string():
    truncated = (
        '[\n  {"i":1,"stance":"attack","confidence":0.8,"rationale":"undermines it"},\n'
        '  {"i":2,"stance":"support","confidence":0.6,"rationale":"corroborates"},\n'
        '  {"i":3,"stance":"neutral","confidence":0.4,"rationale":"Economic'
    )
    parsed = extract_json_array(truncated)
    assert parsed is not None
    assert [entry["i"] for entry in parsed] == [1, 2]
    assert parsed[1]["stance"] == "support"


def test_salvages_when_the_closing_bracket_is_missing_entirely():
    parsed = extract_json_array('[{"i":1,"stance":"support","confidence":0.5,"rationale":"x"}')
    assert parsed is not None
    assert len(parsed) == 1


def test_returns_none_when_there_is_no_array_at_all():
    assert extract_json_array("I cannot classify these candidates.") is None


def test_returns_none_when_the_array_holds_no_recoverable_objects():
    assert extract_json_array("[ , , ") is None


def test_a_bare_json_object_is_not_treated_as_an_array():
    assert extract_json_array('{"stance":"support"}') is None
