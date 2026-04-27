from groundwork_worker.quotes import locate

PASSAGE = (
    "A randomized controlled trial across 12 countries found that childhood vaccination\n"
    "programs achieving 95% coverage reduced measles incidence by 98%.  Widespread "
    "immunization therefore effectively eliminates endemic transmission."
)


def test_exact_quote_returns_its_own_offsets():
    found = locate(PASSAGE, "effectively eliminates endemic transmission")
    assert found is not None
    assert PASSAGE[found[0] : found[1]] == "effectively eliminates endemic transmission"


def test_quote_spanning_a_line_break_is_located():
    found = locate(PASSAGE, "childhood vaccination programs achieving 95% coverage")
    assert found is not None
    assert "childhood vaccination" in PASSAGE[found[0] : found[1]]
    assert "95% coverage" in PASSAGE[found[0] : found[1]]


def test_collapsed_whitespace_still_matches():
    found = locate(PASSAGE, "by  98%.   Widespread immunization")
    assert found is not None


def test_smart_quotes_and_dashes_are_folded():
    passage = "The result — a 40% drop — held in the authors' analysis."
    found = locate(passage, "a 40% drop - held in the authors' analysis")
    assert found is not None


def test_elided_quote_spans_from_head_to_tail():
    found = locate(PASSAGE, "A randomized controlled trial … reduced measles incidence by 98%")
    assert found is not None
    assert PASSAGE[found[0] :].startswith("A randomized")
    assert PASSAGE[found[0] : found[1]].endswith("98%")


def test_absent_quote_is_not_located():
    assert locate(PASSAGE, "the trial was funded by industry") is None


def test_empty_quote_is_not_located():
    assert locate(PASSAGE, "") is None
    assert locate(PASSAGE, "   ") is None


def test_long_quote_with_an_inner_deviation_matches_by_anchors():
    needle = (
        "A randomized controlled trial across 12 nations found that childhood vaccination "
        "programs achieving 95% coverage reduced measles incidence by 98%"
    )
    found = locate(PASSAGE, needle)
    assert found is not None


def test_offsets_are_never_beyond_the_passage():
    for needle in ("Widespread immunization", "98%", "12 countries"):
        found = locate(PASSAGE, needle)
        assert found is not None
        assert 0 <= found[0] < found[1] <= len(PASSAGE)
