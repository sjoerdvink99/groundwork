from groundwork.agents.command import coerce_directive
from groundwork.agents.operations.generation import (
    coerce_claim_candidates,
    coerce_rebuttal_candidates,
)
from groundwork.agents.parsing import indexed_items, text_field


def test_null_fields_read_as_empty():
    assert text_field({"text": None}, "text") == ""
    assert text_field({}, "text") == ""
    assert indexed_items({"refs": None}, "refs", ["a"]) == []


def test_indexed_items_ignores_out_of_range_and_non_numeric_entries():
    entry = {"refs": [1, "2", 9, 0, -1, None, "x"]}
    assert indexed_items(entry, "refs", ["a", "b"]) == ["a", "b"]


def test_candidates_survive_null_references():
    rebuttals = [{"text": "r", "attack_level": "claim", "target": "A1", "grounded_in": None}]
    assert coerce_rebuttal_candidates(rebuttals, ["A1"], ["A2"])[0]["grounded_in"] == []
    claims = [{"text": None}, {"text": "c", "warrant": None, "supporting": None}]
    [candidate] = coerce_claim_candidates(claims, [("A1.G1", "g")])
    assert candidate["text"] == "c"
    assert candidate["warrant"] == ""


def test_a_null_question_falls_back_to_the_utterance():
    directive = coerce_directive({"intent": "ask", "question": None}, "what next?")
    assert directive.question == "what next?"
