from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class NodeKind(StrEnum):
    CLAIM = "claim"
    GROUNDS = "grounds"
    WARRANT = "warrant"
    BACKING = "backing"
    QUALIFIER = "qualifier"
    REBUTTAL = "rebuttal"
    THEME = "theme"


COMPONENT_KINDS: tuple[NodeKind, ...] = (
    NodeKind.CLAIM,
    NodeKind.GROUNDS,
    NodeKind.WARRANT,
    NodeKind.BACKING,
    NodeKind.QUALIFIER,
    NodeKind.REBUTTAL,
)


class EdgeKind(StrEnum):
    GROUNDS_FOR = "GROUNDS_FOR"
    WARRANTS = "WARRANTS"
    BACKS = "BACKS"
    QUALIFIES = "QUALIFIES"
    REBUTS = "REBUTS"
    UNDERMINES = "UNDERMINES"
    DRAWS_ON = "DRAWS_ON"
    MEMBER_OF = "MEMBER_OF"
    CORROBORATES = "CORROBORATES"
    REPLICATES = "REPLICATES"
    REFINES = "REFINES"
    CONTENDS = "CONTENDS"
    SIMILAR = "SIMILAR"


Pair = tuple[NodeKind, NodeKind]

_C = NodeKind.CLAIM
_G = NodeKind.GROUNDS
_W = NodeKind.WARRANT
_B = NodeKind.BACKING
_Q = NodeKind.QUALIFIER
_R = NodeKind.REBUTTAL
_T = NodeKind.THEME

ADMISSIBLE: dict[EdgeKind, frozenset[Pair]] = {
    EdgeKind.GROUNDS_FOR: frozenset({(_G, _C), (_T, _C)}),
    EdgeKind.WARRANTS: frozenset({(_W, _C)}),
    EdgeKind.BACKS: frozenset({(_B, _W)}),
    EdgeKind.QUALIFIES: frozenset({(_Q, _C)}),
    EdgeKind.REBUTS: frozenset({(_R, _C), (_R, _G), (_R, _W)}),
    EdgeKind.UNDERMINES: frozenset({(_R, _W), (_R, _G), (_C, _C), (_G, _C), (_T, _C)}),
    EdgeKind.DRAWS_ON: frozenset(
        {
            (_W, _G),
            (_C, _C),
            (_C, _G),
            (_C, _B),
            (_C, _W),
            (_R, _C),
            (_R, _G),
        }
    ),
    EdgeKind.MEMBER_OF: frozenset({(_C, _T), (_G, _T), (_W, _T), (_B, _T), (_Q, _T), (_R, _T)}),
    EdgeKind.CORROBORATES: frozenset({(_C, _C), (_G, _G), (_W, _W), (_B, _B), (_T, _T), (_T, _C)}),
    EdgeKind.REPLICATES: frozenset({(_C, _C)}),
    EdgeKind.REFINES: frozenset({(_C, _C)}),
    EdgeKind.CONTENDS: frozenset({(_C, _C)}),
    EdgeKind.SIMILAR: frozenset({(_C, _C), (_W, _W)}),
}

AUTHORABLE_EDGES: tuple[EdgeKind, ...] = (
    EdgeKind.GROUNDS_FOR,
    EdgeKind.WARRANTS,
    EdgeKind.BACKS,
    EdgeKind.QUALIFIES,
    EdgeKind.REBUTS,
    EdgeKind.MEMBER_OF,
    EdgeKind.DRAWS_ON,
    EdgeKind.CORROBORATES,
    EdgeKind.UNDERMINES,
)

CORPUS_RELATIONS: tuple[EdgeKind, ...] = (
    EdgeKind.CORROBORATES,
    EdgeKind.REPLICATES,
    EdgeKind.REFINES,
    EdgeKind.CONTENDS,
    EdgeKind.SIMILAR,
)

STRUCTURAL_RELATION: dict[NodeKind, EdgeKind] = {
    NodeKind.GROUNDS: EdgeKind.GROUNDS_FOR,
    NodeKind.WARRANT: EdgeKind.WARRANTS,
    NodeKind.BACKING: EdgeKind.BACKS,
    NodeKind.QUALIFIER: EdgeKind.QUALIFIES,
    NodeKind.REBUTTAL: EdgeKind.REBUTS,
}

ATTACK_LEVELS: frozenset[NodeKind] = frozenset(target for _, target in ADMISSIBLE[EdgeKind.REBUTS])


def admissible(relation: EdgeKind, source: NodeKind, target: NodeKind) -> bool:
    return (source, target) in ADMISSIBLE[relation]


def admissible_relations(source: NodeKind, target: NodeKind) -> list[EdgeKind]:
    return [relation for relation in AUTHORABLE_EDGES if admissible(relation, source, target)]


def infer_relation(source: NodeKind, target: NodeKind) -> EdgeKind | None:
    relations = admissible_relations(source, target)
    return relations[0] if relations else None


def structural_target(kind: NodeKind) -> NodeKind | None:
    relation = STRUCTURAL_RELATION.get(kind)
    if relation is None:
        return None
    targets = {target for source, target in ADMISSIBLE[relation] if source == kind}
    return next(iter(targets)) if len(targets) == 1 else None


def annotation_target(kind: NodeKind) -> NodeKind | None:
    if kind is NodeKind.CLAIM:
        return None
    return structural_target(kind) or NodeKind.CLAIM


class Actor(StrEnum):
    ANALYST = "analyst"
    AGENT = "agent"


class GraphOperation(StrEnum):
    MATERIALIZE = "MATERIALIZE"
    AUTHOR = "AUTHOR"
    LINK = "LINK"
    RELABEL = "RELABEL"
    DELETE = "DELETE"
    GROUP = "GROUP"
    INTERPRET = "INTERPRET"
    DISSOLVE = "DISSOLVE"
    OVERRIDE = "OVERRIDE"
    SET_ASIDE = "SET_ASIDE"
    ASSESS = "ASSESS"
    PROMOTE = "PROMOTE"
    RECORD = "RECORD"


AGENT_OPERATIONS: frozenset[GraphOperation] = frozenset({GraphOperation.RECORD})

ANALYST_OPERATIONS: frozenset[GraphOperation] = frozenset(GraphOperation) - AGENT_OPERATIONS


@dataclass(frozen=True)
class ProposalLink:
    relation: EdgeKind
    source: NodeKind
    target: NodeKind
    handle: str = ""


@dataclass(frozen=True)
class Proposal:
    kind: NodeKind
    text: str
    links: tuple[ProposalLink, ...] = ()


def validate_proposal(proposal: Proposal) -> list[str]:
    violations: list[str] = []
    if proposal.kind not in COMPONENT_KINDS:
        violations.append(f"proposal kind {proposal.kind} is not a component kind")
    if not proposal.text.strip():
        violations.append("proposal text is empty")
    for link in proposal.links:
        if proposal.kind not in (link.source, link.target):
            violations.append(f"link {link.relation} does not touch the proposed {proposal.kind}")
        if not admissible(link.relation, link.source, link.target):
            violations.append(
                f"{link.relation} is not admissible for ({link.source}, {link.target})"
            )
    return violations


@dataclass(frozen=True)
class GraphNode:
    id: str
    kind: NodeKind


@dataclass(frozen=True)
class GraphEdge:
    source: str
    target: str
    kind: EdgeKind


def check_well_formed(nodes: list[GraphNode], edges: list[GraphEdge]) -> list[str]:
    violations: list[str] = []
    kinds: dict[str, NodeKind] = {}
    for node in nodes:
        if node.id in kinds:
            violations.append(f"duplicate node id {node.id}")
        kinds[node.id] = node.kind
    for edge in edges:
        if edge.source == edge.target:
            violations.append(f"self loop on {edge.source}")
            continue
        source = kinds.get(edge.source)
        target = kinds.get(edge.target)
        if source is None or target is None:
            violations.append(f"dangling {edge.kind} edge {edge.source} -> {edge.target}")
            continue
        if not admissible(edge.kind, source, target):
            violations.append(f"{edge.kind} is not admissible for ({source}, {target})")
    return violations
