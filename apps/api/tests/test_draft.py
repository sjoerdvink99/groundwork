from groundwork.agents.draft import clean_draft


class TestCleanDraft:
    def test_keeps_a_plain_sentence(self):
        assert clean_draft("Export controls slow domestic chip production.") == (
            "Export controls slow domestic chip production."
        )

    def test_strips_quotes_bullets_and_surrounding_whitespace(self):
        assert clean_draft('  - "Rising sea levels threaten coastal infrastructure."  ') == (
            "Rising sea levels threaten coastal infrastructure."
        )

    def test_strips_a_leading_kind_label(self):
        assert clean_draft("Warrant: Peer review signals methodological care.") == (
            "Peer review signals methodological care."
        )
        assert clean_draft("REBUTTAL:  Sampling was limited to one region.") == (
            "Sampling was limited to one region."
        )

    def test_keeps_a_colon_that_is_not_a_kind_label(self):
        assert clean_draft("The finding is narrow: it covers one region only.") == (
            "The finding is narrow: it covers one region only."
        )

    def test_takes_the_first_non_empty_line(self):
        raw = "\n\nSubsidies reshape battery supply chains.\nLet me know if you want another."
        assert clean_draft(raw) == "Subsidies reshape battery supply chains."

    def test_truncates_a_runaway_answer(self):
        assert len(clean_draft("word " * 200)) == 320

    def test_blank_output_yields_nothing(self):
        assert clean_draft("") == ""
        assert clean_draft("\n  \n") == ""
