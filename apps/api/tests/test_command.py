from groundwork.agents.command import coerce_directive
from groundwork.agents.parsing import extract_json_object
from groundwork_shared.grammar import NodeKind

UTTERANCE = "get me all evidence about export controls"


class TestCoerceDirective:
    def test_gather_maps_evidence_to_grounds(self):
        directive = coerce_directive(
            {
                "intent": "gather",
                "reply": "Gathering evidence on export controls.",
                "query": "export controls",
                "kinds": ["evidence"],
            },
            UTTERANCE,
        )
        assert directive.intent == "gather"
        assert directive.query == "export controls"
        assert directive.kinds == (NodeKind.GROUNDS,)

    def test_gather_normalizes_plural_kinds_and_drops_unknown(self):
        directive = coerce_directive(
            {"intent": "gather", "query": "q", "kinds": ["Claims", "rebuttals", "vibes"]},
            UTTERANCE,
        )
        assert directive.kinds == (NodeKind.CLAIM, NodeKind.REBUTTAL)

    def test_gather_without_query_falls_back_to_the_utterance(self):
        directive = coerce_directive({"intent": "gather", "kinds": []}, UTTERANCE)
        assert directive.query == UTTERANCE

    def test_gather_keeps_a_requested_count(self):
        directive = coerce_directive(
            {"intent": "gather", "query": "europe", "kinds": ["backing"], "count": 1},
            UTTERANCE,
        )
        assert directive.count == 1

    def test_gather_count_tolerates_floats_and_numeric_strings(self):
        for raw, expected in ((2.0, 2), ("3", 3)):
            directive = coerce_directive(
                {"intent": "gather", "query": "q", "kinds": [], "count": raw}, UTTERANCE
            )
            assert directive.count == expected

    def test_gather_count_clamps_and_drops_garbage(self):
        for raw, expected in (
            (99, 12),
            (0, None),
            (-4, None),
            (None, None),
            ("many", None),
            (True, None),
        ):
            directive = coerce_directive(
                {"intent": "gather", "query": "q", "kinds": [], "count": raw}, UTTERANCE
            )
            assert directive.count == expected

    def test_frame_keeps_at_most_three_distinct_claims(self):
        directive = coerce_directive(
            {
                "intent": "frame",
                "reply": "Framed as opposing claims.",
                "claims": ["A", "A", " B ", "", "C", "D"],
            },
            UTTERANCE,
        )
        assert directive.intent == "frame"
        assert directive.claims == ("A", "B", "C")

    def test_frame_without_claims_degrades_to_unclear(self):
        directive = coerce_directive({"intent": "frame", "claims": []}, UTTERANCE)
        assert directive.intent == "unclear"
        assert directive.reply

    def test_ask_keeps_the_question(self):
        directive = coerce_directive(
            {
                "intent": "ask",
                "reply": "Answering from the corpus.",
                "question": "What steps de-risk export controls?",
            },
            UTTERANCE,
        )
        assert directive.intent == "ask"
        assert directive.question == "What steps de-risk export controls?"
        assert directive.reply

    def test_ask_without_question_falls_back_to_the_utterance(self):
        directive = coerce_directive({"intent": "ask"}, UTTERANCE)
        assert directive.intent == "ask"
        assert directive.question == UTTERANCE

    def test_garbage_degrades_to_unclear_with_a_reply(self):
        for garbage in (None, [], "text", {"intent": "dance"}):
            directive = coerce_directive(garbage, UTTERANCE)
            assert directive.intent == "unclear"
            assert directive.reply


class TestExtractJsonObject:
    def test_parses_an_object_wrapped_in_prose(self):
        assert extract_json_object('Sure! {"intent": "gather"} Done.') == {"intent": "gather"}

    def test_parses_an_object_followed_by_a_stray_brace(self):
        assert extract_json_object('{"a": 1} }') == {"a": 1}

    def test_salvages_an_object_wrapped_in_an_array(self):
        assert extract_json_object('[{"a": 1}]') == {"a": 1}

    def test_rejects_plain_text_and_bare_arrays(self):
        assert extract_json_object("no json here") is None
        assert extract_json_object("[1, 2, 3]") is None
