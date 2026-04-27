import pytest
from groundwork_shared.enums import RelationType
from groundwork_shared.schemas import CrossDocRelationResult, GroundingCheckResult
from pydantic import ValidationError


def test_grounding_check_result_basic() -> None:
    result = GroundingCheckResult(
        is_grounded=True,
        supporting_passages=["passage 1", "passage 2"],
        reasoning="The claim is directly supported.",
    )
    assert result.is_grounded is True
    assert len(result.supporting_passages) == 2
    assert result.quantitative_check_passed is True


def test_grounding_check_result_empty_passages_default() -> None:
    result = GroundingCheckResult(
        is_grounded=False,
        reasoning="No support found.",
    )
    assert result.supporting_passages == []


def test_cross_doc_relation_result_basic() -> None:
    result = CrossDocRelationResult(
        relation_type=RelationType.SUPPORT,
        confidence=0.8,
        reasoning="Document A supports document B's claim.",
    )
    assert result.relation_type == RelationType.SUPPORT
    assert result.confidence == 0.8


def test_cross_doc_relation_all_types() -> None:
    for relation_type in RelationType:
        result = CrossDocRelationResult(
            relation_type=relation_type,
            confidence=0.5,
            reasoning="test",
        )
        assert result.relation_type == relation_type


def test_cross_doc_confidence_bounds() -> None:
    with pytest.raises(ValidationError):
        CrossDocRelationResult(
            relation_type=RelationType.ATTACK,
            confidence=1.1,
            reasoning="test",
        )
