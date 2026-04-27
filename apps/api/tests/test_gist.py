from groundwork.agents.gist import clean_gist


class TestCleanGist:
    def test_keeps_a_plain_sentence(self):
        assert clean_gist("Export controls slow domestic chip production.") == (
            "Export controls slow domestic chip production."
        )

    def test_strips_quotes_bullets_and_surrounding_whitespace(self):
        assert clean_gist('  - "Rising sea levels threaten coastal infrastructure."  ') == (
            "Rising sea levels threaten coastal infrastructure."
        )

    def test_takes_the_first_non_empty_line(self):
        raw = "\n\nSubsidies reshape battery supply chains.\nThese components also mention cost."
        assert clean_gist(raw) == "Subsidies reshape battery supply chains."

    def test_truncates_a_runaway_answer(self):
        assert len(clean_gist("word " * 200)) == 140

    def test_blank_output_yields_nothing(self):
        assert clean_gist("") == ""
        assert clean_gist("\n  \n") == ""
