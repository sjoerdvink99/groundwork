import uuid

from groundwork.repositories.views.argument_graph import (
    _RELATION_EDGE,
    _backing_target,
    _rebuttal_edge,
)
from groundwork_shared.enums import RebuttalType, RelationType
from groundwork_shared.grammar import EdgeKind, NodeKind, admissible

CLAIM = uuid.uuid4()
WARRANT = uuid.uuid4()
OTHER_WARRANT = uuid.uuid4()
FOREIGN = uuid.uuid4()


class TestRebuttalEdge:
    def test_rebutting_targets_its_own_claim(self):
        assert _rebuttal_edge(RebuttalType.REBUTTING, None, [WARRANT], CLAIM) == (CLAIM, "REBUTS")

    def test_undercutting_undermines_its_own_warrant(self):
        assert _rebuttal_edge(RebuttalType.UNDERCUTTING, WARRANT, [WARRANT], CLAIM) == (
            WARRANT,
            "UNDERMINES",
        )

    def test_undercutting_without_stored_target_still_reaches_its_warrant(self):
        assert _rebuttal_edge(RebuttalType.UNDERCUTTING, None, [WARRANT], CLAIM) == (
            WARRANT,
            "UNDERMINES",
        )

    def test_undercutting_without_a_warrant_falls_back_to_the_claim(self):
        assert _rebuttal_edge(RebuttalType.UNDERCUTTING, None, [], CLAIM) == (CLAIM, "REBUTS")

    def test_warrant_target_outside_the_argument_is_ignored(self):
        assert _rebuttal_edge(RebuttalType.REBUTTING, FOREIGN, [WARRANT], CLAIM) == (
            CLAIM,
            "REBUTS",
        )

    def test_undercutting_reroutes_a_foreign_warrant_target_to_its_own_warrant(self):
        assert _rebuttal_edge(RebuttalType.UNDERCUTTING, FOREIGN, [WARRANT], CLAIM) == (
            WARRANT,
            "UNDERMINES",
        )

    def test_every_rebuttal_type_connects_when_the_argument_has_a_claim(self):
        for rebuttal_type in RebuttalType:
            for warrants in ([], [WARRANT]):
                for stored in (None, WARRANT, FOREIGN):
                    assert _rebuttal_edge(rebuttal_type, stored, warrants, CLAIM) is not None

    def test_no_edge_when_the_argument_has_neither_claim_nor_warrant(self):
        assert _rebuttal_edge(RebuttalType.REBUTTING, None, [], None) is None

    def test_a_claimless_argument_still_undermines_its_warrant(self):
        assert _rebuttal_edge(RebuttalType.UNDERCUTTING, None, [WARRANT], None) == (
            WARRANT,
            "UNDERMINES",
        )

    def test_resolved_target_is_always_inside_the_argument(self):
        own = {CLAIM, WARRANT, OTHER_WARRANT}
        for rebuttal_type in RebuttalType:
            for stored in (None, WARRANT, OTHER_WARRANT, FOREIGN):
                resolved = _rebuttal_edge(rebuttal_type, stored, [WARRANT, OTHER_WARRANT], CLAIM)
                assert resolved is not None
                assert resolved[0] in own


class TestBackingTarget:
    def test_honours_its_own_stored_warrant(self):
        assert _backing_target(WARRANT, [WARRANT, OTHER_WARRANT]) == WARRANT

    def test_falls_back_when_the_stored_warrant_is_not_in_the_graph(self):
        assert _backing_target(FOREIGN, [WARRANT]) == WARRANT

    def test_falls_back_when_no_warrant_is_stored(self):
        assert _backing_target(None, [WARRANT]) == WARRANT

    def test_no_target_without_a_warrant(self):
        assert _backing_target(None, []) is None
        assert _backing_target(FOREIGN, []) is None


class TestDirectionality:
    def test_every_edge_the_repository_emits_is_admissible(self):
        emitted = [
            (EdgeKind.GROUNDS_FOR, NodeKind.GROUNDS, NodeKind.CLAIM),
            (EdgeKind.WARRANTS, NodeKind.WARRANT, NodeKind.CLAIM),
            (EdgeKind.DRAWS_ON, NodeKind.WARRANT, NodeKind.GROUNDS),
            (EdgeKind.BACKS, NodeKind.BACKING, NodeKind.WARRANT),
            (EdgeKind.QUALIFIES, NodeKind.QUALIFIER, NodeKind.CLAIM),
            (EdgeKind.REBUTS, NodeKind.REBUTTAL, NodeKind.CLAIM),
            (EdgeKind.UNDERMINES, NodeKind.REBUTTAL, NodeKind.WARRANT),
            (EdgeKind.CONTENDS, NodeKind.CLAIM, NodeKind.CLAIM),
            (EdgeKind.CORROBORATES, NodeKind.CLAIM, NodeKind.CLAIM),
            (EdgeKind.REPLICATES, NodeKind.CLAIM, NodeKind.CLAIM),
            (EdgeKind.REFINES, NodeKind.CLAIM, NodeKind.CLAIM),
            (EdgeKind.SIMILAR, NodeKind.WARRANT, NodeKind.WARRANT),
        ]
        for relation, source, target in emitted:
            assert admissible(relation, source, target), f"{source}-{relation}->{target}"


class TestCrossDocumentRelations:
    def test_every_relation_type_maps_to_a_distinct_edge(self):
        mapped = [_RELATION_EDGE[relation.value] for relation in RelationType]
        assert len(set(mapped)) == len(mapped)

    def test_the_map_covers_every_relation_type(self):
        for relation in RelationType:
            assert relation.value in _RELATION_EDGE

    def test_the_reverse_direction_is_rejected_for_asymmetric_relations(self):
        asymmetric = [
            (EdgeKind.GROUNDS_FOR, NodeKind.CLAIM, NodeKind.GROUNDS),
            (EdgeKind.WARRANTS, NodeKind.CLAIM, NodeKind.WARRANT),
            (EdgeKind.BACKS, NodeKind.WARRANT, NodeKind.BACKING),
            (EdgeKind.QUALIFIES, NodeKind.CLAIM, NodeKind.QUALIFIER),
            (EdgeKind.REBUTS, NodeKind.CLAIM, NodeKind.REBUTTAL),
            (EdgeKind.UNDERMINES, NodeKind.WARRANT, NodeKind.REBUTTAL),
        ]
        for relation, source, target in asymmetric:
            assert not admissible(relation, source, target), f"{source}-{relation}->{target}"
