import importlib.util
from pathlib import Path

from groundwork_shared.grammar import (
    ADMISSIBLE,
    AGENT_OPERATIONS,
    ANALYST_OPERATIONS,
    ATTACK_LEVELS,
    AUTHORABLE_EDGES,
    COMPONENT_KINDS,
    CORPUS_RELATIONS,
    EdgeKind,
    GraphEdge,
    GraphNode,
    GraphOperation,
    NodeKind,
    Proposal,
    ProposalLink,
    admissible_relations,
    annotation_target,
    check_well_formed,
    infer_relation,
    structural_target,
    validate_proposal,
)

REPO_ROOT = Path(__file__).resolve().parents[3]


def test_every_edge_kind_has_admissible_pairs():
    for kind in EdgeKind:
        assert ADMISSIBLE[kind], kind


def test_attack_levels_are_the_aspic_trichotomy():
    assert ATTACK_LEVELS == {NodeKind.CLAIM, NodeKind.GROUNDS, NodeKind.WARRANT}


def test_operations_partition_by_actor():
    assert AGENT_OPERATIONS == {GraphOperation.RECORD}
    assert ANALYST_OPERATIONS | AGENT_OPERATIONS == set(GraphOperation)
    assert not ANALYST_OPERATIONS & AGENT_OPERATIONS


def test_structural_inference_matches_toulmin_layout():
    assert infer_relation(NodeKind.GROUNDS, NodeKind.CLAIM) == EdgeKind.GROUNDS_FOR
    assert infer_relation(NodeKind.WARRANT, NodeKind.CLAIM) == EdgeKind.WARRANTS
    assert infer_relation(NodeKind.BACKING, NodeKind.WARRANT) == EdgeKind.BACKS
    assert infer_relation(NodeKind.QUALIFIER, NodeKind.CLAIM) == EdgeKind.QUALIFIES
    assert infer_relation(NodeKind.REBUTTAL, NodeKind.CLAIM) == EdgeKind.REBUTS
    assert infer_relation(NodeKind.THEME, NodeKind.CLAIM) == EdgeKind.GROUNDS_FOR
    assert infer_relation(NodeKind.THEME, NodeKind.THEME) == EdgeKind.CORROBORATES
    assert infer_relation(NodeKind.CLAIM, NodeKind.CLAIM) == EdgeKind.DRAWS_ON
    assert infer_relation(NodeKind.CLAIM, NodeKind.REBUTTAL) is None
    assert infer_relation(NodeKind.BACKING, NodeKind.CLAIM) is None


def test_admissible_relations_are_authorable_and_ordered():
    relations = admissible_relations(NodeKind.CLAIM, NodeKind.CLAIM)
    assert relations == [EdgeKind.DRAWS_ON, EdgeKind.CORROBORATES, EdgeKind.UNDERMINES]
    for relation in relations:
        assert relation in AUTHORABLE_EDGES


def test_theme_membership_is_member_of():
    for kind in COMPONENT_KINDS:
        assert infer_relation(kind, NodeKind.THEME) == EdgeKind.MEMBER_OF
    assert ADMISSIBLE[EdgeKind.MEMBER_OF] == {(kind, NodeKind.THEME) for kind in COMPONENT_KINDS}
    assert not any(target == NodeKind.THEME for _, target in ADMISSIBLE[EdgeKind.DRAWS_ON])


def test_corpus_relations_are_not_authorable():
    for relation in CORPUS_RELATIONS:
        if relation is EdgeKind.CORROBORATES:
            continue
        assert relation not in AUTHORABLE_EDGES


def test_structural_target_is_unique_per_kind():
    assert structural_target(NodeKind.WARRANT) == NodeKind.CLAIM
    assert structural_target(NodeKind.BACKING) == NodeKind.WARRANT
    assert structural_target(NodeKind.QUALIFIER) == NodeKind.CLAIM
    assert structural_target(NodeKind.GROUNDS) == NodeKind.CLAIM
    assert structural_target(NodeKind.REBUTTAL) is None
    assert structural_target(NodeKind.CLAIM) is None


def test_an_annotation_attaches_where_the_grammar_admits_it():
    assert annotation_target(NodeKind.CLAIM) is None
    assert annotation_target(NodeKind.BACKING) == NodeKind.WARRANT
    for kind in COMPONENT_KINDS:
        target = annotation_target(kind)
        if target is not None:
            assert admissible_relations(kind, target)


def test_valid_proposal_passes():
    proposal = Proposal(
        kind=NodeKind.REBUTTAL,
        text="The stockpile inventory contradicts this.",
        links=(
            ProposalLink(EdgeKind.REBUTS, NodeKind.REBUTTAL, NodeKind.WARRANT, "A1"),
            ProposalLink(EdgeKind.DRAWS_ON, NodeKind.REBUTTAL, NodeKind.CLAIM, "A3"),
        ),
    )
    assert validate_proposal(proposal) == []


def test_proposal_rejects_theme_kind_empty_text_and_untouched_links():
    assert validate_proposal(Proposal(kind=NodeKind.THEME, text="x"))
    assert validate_proposal(Proposal(kind=NodeKind.CLAIM, text="  "))
    untouched = Proposal(
        kind=NodeKind.CLAIM,
        text="x",
        links=(ProposalLink(EdgeKind.BACKS, NodeKind.BACKING, NodeKind.WARRANT, "A1"),),
    )
    assert any("does not touch" in v for v in validate_proposal(untouched))


def test_proposal_rejects_inadmissible_link():
    proposal = Proposal(
        kind=NodeKind.QUALIFIER,
        text="x",
        links=(ProposalLink(EdgeKind.QUALIFIES, NodeKind.QUALIFIER, NodeKind.GROUNDS, "A1"),),
    )
    assert any("not admissible" in v for v in validate_proposal(proposal))


def test_check_well_formed_accepts_a_toulmin_argument():
    nodes = [
        GraphNode("c", NodeKind.CLAIM),
        GraphNode("g", NodeKind.GROUNDS),
        GraphNode("w", NodeKind.WARRANT),
        GraphNode("b", NodeKind.BACKING),
        GraphNode("q", NodeKind.QUALIFIER),
        GraphNode("r", NodeKind.REBUTTAL),
    ]
    edges = [
        GraphEdge("g", "c", EdgeKind.GROUNDS_FOR),
        GraphEdge("w", "c", EdgeKind.WARRANTS),
        GraphEdge("b", "w", EdgeKind.BACKS),
        GraphEdge("q", "c", EdgeKind.QUALIFIES),
        GraphEdge("r", "w", EdgeKind.UNDERMINES),
    ]
    assert check_well_formed(nodes, edges) == []


def test_check_well_formed_reports_violations():
    nodes = [GraphNode("c", NodeKind.CLAIM), GraphNode("c", NodeKind.GROUNDS)]
    edges = [
        GraphEdge("c", "c", EdgeKind.GROUNDS_FOR),
        GraphEdge("c", "missing", EdgeKind.WARRANTS),
        GraphEdge("missing2", "c", EdgeKind.BACKS),
    ]
    violations = check_well_formed(nodes, edges)
    assert any("duplicate" in v for v in violations)
    assert any("self loop" in v for v in violations)
    assert any("dangling" in v for v in violations)

    typed = check_well_formed(
        [GraphNode("b", NodeKind.BACKING), GraphNode("c", NodeKind.CLAIM)],
        [GraphEdge("b", "c", EdgeKind.BACKS)],
    )
    assert any("not admissible" in v for v in typed)


def test_generated_typescript_is_fresh():
    spec = importlib.util.spec_from_file_location(
        "gen_grammar_ts", REPO_ROOT / "scripts" / "gen_grammar_ts.py"
    )
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    generated = REPO_ROOT / "apps" / "web" / "src" / "lib" / "grammar.gen.ts"
    assert generated.read_text() == module.render()
