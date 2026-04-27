from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import UseCase


def test_corpus_context_defaults() -> None:
    ctx = CorpusContext()
    assert ctx.use_case is None
    assert ctx.role is None
    assert ctx.domain is None
    assert ctx.custom_instructions is None
    assert ctx.extraction_focus is None


def test_corpus_context_with_values() -> None:
    ctx = CorpusContext(
        use_case=UseCase.SCIENCE,
        role="researcher",
        domain="climate",
        custom_instructions="Focus on empirical claims.",
        extraction_focus="treatment durability",
    )
    assert ctx.use_case == UseCase.SCIENCE
    assert ctx.role == "researcher"
    assert ctx.domain == "climate"
    assert ctx.extraction_focus == "treatment durability"


def test_corpus_context_serialises_to_json_dict() -> None:
    ctx = CorpusContext(use_case=UseCase.POLICY)
    data = ctx.model_dump(mode="json")
    assert data["use_case"] == "policy"
    assert data["role"] is None
