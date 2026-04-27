from types import SimpleNamespace
from typing import cast
from uuid import UUID, uuid4

from groundwork.agents.handles import HandleTable
from groundwork.agents.operations import _compare_profiles, _compare_section
from groundwork.repositories.models import ArgumentModel


def _table(*argument_ids: UUID) -> HandleTable:
    return HandleTable(argument_order=list(argument_ids))


def _arg(
    grounds: int = 0,
    warrants: int = 0,
    backings: int = 0,
    qualifiers: int = 0,
    rebuttals: int = 0,
    claim_type: str = "empirical",
    claim_text: str = "A claim",
) -> ArgumentModel:
    aid = uuid4()
    return cast(
        ArgumentModel,
        SimpleNamespace(
            id=aid,
            claims=[SimpleNamespace(text=claim_text, claim_type=claim_type)],
            grounds=[SimpleNamespace() for _ in range(grounds)],
            warrants=[SimpleNamespace() for _ in range(warrants)],
            backings=[SimpleNamespace() for _ in range(backings)],
            qualifiers=[SimpleNamespace() for _ in range(qualifiers)],
            rebuttals=[SimpleNamespace() for _ in range(rebuttals)],
        ),
    )


def test_compare_profiles_builds_structural_and_robustness_profile() -> None:
    full = _arg(grounds=2, warrants=1, backings=1, qualifiers=1, rebuttals=1)
    bare = _arg(grounds=1)
    table = _table(full.id, bare.id)
    robustness = {str(full.id): {"robustness": "supported", "load_bearing": []}}

    profiles = _compare_profiles([full, bare], table, robustness)

    assert [p["handle"] for p in profiles] == ["A1", "A2"]
    assert profiles[0]["roles_present"] == 4
    assert profiles[0]["robustness"] == "supported"
    assert profiles[0]["grounds_count"] == 2
    assert profiles[0]["rebuttal_count"] == 1
    # bare argument: only grounds present of the four structural roles
    assert profiles[1]["roles_present"] == 1
    assert profiles[1]["robustness"] is None


def test_compare_profiles_skips_claimless_arguments() -> None:
    claimless = _arg()
    claimless.claims = []
    profiles = _compare_profiles([claimless], _table(), {})
    assert profiles == []


def test_compare_section_lists_arguments_and_shared_reasoning() -> None:
    a = _arg(grounds=2, warrants=1)
    table = _table(a.id)
    profiles = _compare_profiles([a], table, {})
    pair_a, pair_b = uuid4(), uuid4()
    section = _compare_section(
        profiles,
        [{"argument_id_a": str(pair_a), "argument_id_b": str(pair_b), "similarity": 0.91}],
        _table(pair_a, pair_b),
    )
    assert "Argument comparison" in section
    assert "A1" in section
    assert "Shared reasoning" in section
    assert "shared warrant" in section
