import uuid
from types import SimpleNamespace
from typing import cast

import groundwork.agents.operations.retrieval as retrieval
from groundwork.agents.context import AuthoredClaimInput, OperationContext, SemanticGroupInput
from groundwork.agents.handles import build_handle_table
from groundwork.agents.operations.grounding import (
    ScoredHypothesis,
    _contested_handles,
    _hypothesis_summary,
    _judged_pieces,
    _score_hypothesis,
    _sorted_pieces,
    _weigh_context,
)
from groundwork.agents.operations.retrieval import retrieve_evidence
from groundwork.agents.operations.themes import (
    organization_block,
    tagged_candidates,
    theme_by_argument,
    theme_contributions,
)
from groundwork.agents.stance import StanceJudgment
from groundwork.domain.search import ComponentHit
from groundwork.repositories.models import ArgumentModel
from groundwork_shared.enums import Stance

from tests.support import operation_context


def _model(**kwargs: object) -> ArgumentModel:
    return cast(ArgumentModel, SimpleNamespace(**kwargs))


def _argument(
    text: str, grounds: list[str] | None = None, document_id: uuid.UUID | None = None
) -> ArgumentModel:
    return _model(
        id=uuid.uuid4(),
        document_id=document_id or uuid.uuid4(),
        segment=SimpleNamespace(text=text),
        claims=[SimpleNamespace(id=uuid.uuid4(), text=text, claim_type="empirical")],
        qualifiers=[],
        grounds=[
            SimpleNamespace(id=uuid.uuid4(), text=g, grounds_type="statistical")
            for g in (grounds or [])
        ],
        warrants=[],
        backings=[],
        rebuttals=[],
    )


def _claim_of(argument: ArgumentModel) -> ComponentHit:
    claim = argument.claims[0]
    return ComponentHit(
        component_id=claim.id,
        argument_id=argument.id,
        component_type="claim",
        text=claim.text,
    )


def _grounds_of(argument: ArgumentModel, index: int = 0) -> ComponentHit:
    ground = argument.grounds[index]
    return ComponentHit(
        component_id=ground.id,
        argument_id=argument.id,
        component_type="grounds",
        text=ground.text,
    )


def _judgment(stance: Stance, confidence: float = 0.8) -> StanceJudgment:
    return StanceJudgment(stance=stance, confidence=confidence, rationale="because")


def test_score_hypothesis_tallies_pieces():
    args = [
        _argument("supports it", grounds=["measured evidence"]),
        _argument("also supports"),
        _argument("contradicts it"),
    ]
    table = build_handle_table(args)
    components = [_grounds_of(args[0]), _claim_of(args[1]), _claim_of(args[2])]
    judgments = [
        _judgment(Stance.SUPPORT),
        _judgment(Stance.SUPPORT),
        _judgment(Stance.ATTACK),
    ]

    scored = _score_hypothesis(
        AuthoredClaimInput(id="H1", text="a hypothesis"), "C1", components, judgments, table
    )

    assert scored.support_count == 2
    assert scored.attack_count == 1
    assert scored.neutral_count == 0
    assert scored.margin == 1
    assert {p["handle"] for p in scored.pieces} == {"A1.G1", "A2.C", "A3.C"}
    assert [p["component_type"] for p in scored.pieces] == ["grounds", "claim", "claim"]
    assert scored.pieces[0]["text"] == "measured evidence"
    assert scored.pieces[0]["argument_id"] == str(args[0].id)


def test_neutral_evidence_is_ungrounded():
    args = [_argument("unrelated")]
    table = build_handle_table(args)
    scored = _score_hypothesis(
        AuthoredClaimInput(id="H1", text="h"),
        "C1",
        [_claim_of(args[0])],
        [_judgment(Stance.NEUTRAL, confidence=0.0)],
        table,
    )
    assert scored.support_count == 0
    assert scored.attack_count == 0
    assert scored.neutral_count == 1


def test_pieces_are_ordered_by_confidence():
    args = [_argument("strong"), _argument("weak")]
    table = build_handle_table(args)
    scored = _score_hypothesis(
        AuthoredClaimInput(id="H1", text="h"),
        "C1",
        [_claim_of(args[0]), _claim_of(args[1])],
        [_judgment(Stance.SUPPORT, confidence=0.4), _judgment(Stance.SUPPORT, confidence=0.9)],
        table,
    )
    assert [p["handle"] for p in _sorted_pieces(scored.pieces, "support")] == ["A2.C", "A1.C"]


def test_contested_handles_detects_opposing_stances():
    a1, a2 = _argument("one"), _argument("two")
    table = build_handle_table([a1, a2])
    h1 = ScoredHypothesis(
        id="H1",
        label="C1",
        text="h1",
        pieces=[],
        support_count=0,
        attack_count=0,
        neutral_count=0,
        stances={
            str(a1.claims[0].id): _judgment(Stance.SUPPORT),
            str(a2.claims[0].id): _judgment(Stance.SUPPORT),
        },
    )
    h2 = ScoredHypothesis(
        id="H2",
        label="C2",
        text="h2",
        pieces=[],
        support_count=0,
        attack_count=0,
        neutral_count=0,
        stances={
            str(a1.claims[0].id): _judgment(Stance.ATTACK),
            str(a2.claims[0].id): _judgment(Stance.SUPPORT),
        },
    )
    assert _contested_handles([h1, h2], table) == ["A1.C"]
    assert _contested_handles([h1], table) == []


def test_impact_pieces_carry_stance_and_order_by_confidence():
    args = [_argument("gets stronger"), _argument("gets weaker"), _argument("unaffected")]
    table = build_handle_table(args)
    judgments = [
        _judgment(Stance.SUPPORT, confidence=0.9),
        _judgment(Stance.ATTACK, confidence=0.5),
        _judgment(Stance.NEUTRAL, confidence=0.0),
    ]

    pieces = _judged_pieces([_claim_of(a) for a in args], judgments, table)

    assert [p["stance"] for p in pieces] == ["support", "attack", "neutral"]
    assert _sorted_pieces(pieces, "support")[0]["handle"] == "A1.C"
    assert _sorted_pieces(pieces, "attack")[0]["handle"] == "A2.C"


def _ctx(groups: list[SemanticGroupInput]) -> OperationContext:
    return operation_context(semantic_groups=groups)


def test_organization_block_counts_only_retrieved_group_members():
    present, absent = _argument("in pool"), _argument("not retrieved")
    groups = [
        SemanticGroupInput(label="Deterrence", argument_ids=[present.id, absent.id]),
        SemanticGroupInput(label="Empty theme", argument_ids=[absent.id]),
    ]
    block = organization_block([present], _ctx(groups))
    assert block == '- "Deterrence" (1 candidate)'


def test_organization_block_is_absent_without_groups():
    assert organization_block([_argument("a")], _ctx([])) is None


def test_candidates_are_tagged_with_their_theme():
    grouped, ungrouped = _argument("grouped claim"), _argument("loose claim")
    ctx = _ctx([SemanticGroupInput(label="Deterrence", argument_ids=[grouped.id])])
    candidates = tagged_candidates(
        [_claim_of(grouped), _claim_of(ungrouped)], theme_by_argument(ctx)
    )
    assert candidates == [
        "[Deterrence] (claim) grouped claim",
        "(claim) loose claim",
    ]


def test_an_argument_takes_the_label_of_its_first_group():
    arg = _argument("claim")
    ctx = _ctx(
        [
            SemanticGroupInput(label="First", argument_ids=[arg.id]),
            SemanticGroupInput(label="Second", argument_ids=[arg.id]),
        ]
    )
    assert theme_by_argument(ctx)[arg.id] == "First"


def test_grouped_argument_ids_are_deduplicated_in_order():
    a, b = uuid.uuid4(), uuid.uuid4()
    ctx = operation_context(
        semantic_groups=[
            SemanticGroupInput(label="One", argument_ids=[a, b]),
            SemanticGroupInput(label="Two", argument_ids=[b, a]),
        ]
    )
    assert ctx.grouped_argument_ids() == [a, b]


def _piece(stance: str, theme: str | None) -> dict:
    return {"argument_id": str(uuid.uuid4()), "stance": stance, "theme": theme}


def test_theme_contributions_count_stances_per_theme():
    rows = theme_contributions(
        [
            _piece("support", "Semiconductors"),
            _piece("support", "Semiconductors"),
            _piece("attack", "Semiconductors"),
            _piece("neutral", "Cyber"),
            _piece("support", None),
        ]
    )
    assert [r["label"] for r in rows] == ["Semiconductors", "Cyber"]
    top = rows[0]
    assert top["argument_count"] == 3
    assert top["supporting"] == 2
    assert top["opposing"] == 1
    assert rows[1]["argument_count"] == 1
    assert rows[1]["supporting"] == 0


def test_theme_contributions_ignores_untagged_evidence():
    assert theme_contributions([_piece("support", None)]) == []


def test_theme_contributions_supports_impact_key_names():
    rows = theme_contributions([_piece("attack", "Cyber")], "strengthens", "weakens")
    assert rows[0]["weakens"] == 1
    assert rows[0]["strengthens"] == 0


def test_scored_hypothesis_tags_each_piece_with_its_theme():
    grouped, loose = _argument("grouped"), _argument("loose")
    table = build_handle_table([grouped, loose])
    scored = _score_hypothesis(
        AuthoredClaimInput(id="H1", text="h"),
        "C1",
        [_claim_of(grouped), _claim_of(loose)],
        [_judgment(Stance.SUPPORT), _judgment(Stance.ATTACK)],
        table,
        {grouped.id: "Semiconductors"},
    )
    by_arg = {p["argument_id"]: p["theme"] for p in scored.pieces}
    assert by_arg[str(grouped.id)] == "Semiconductors"
    assert by_arg[str(loose.id)] is None


def test_impact_pieces_carry_their_theme():
    arg = _argument("claim")
    pieces = _judged_pieces(
        [_claim_of(arg)], [_judgment(Stance.SUPPORT)], build_handle_table([arg]), {arg.id: "Cyber"}
    )
    assert pieces[0]["theme"] == "Cyber"


def _scored(label: str, support: int = 1, attack: int = 0) -> ScoredHypothesis:
    return ScoredHypothesis(
        id=label,
        label=label,
        text=f"claim {label}",
        pieces=[],
        support_count=support,
        attack_count=attack,
        neutral_count=0,
    )


def test_weigh_context_lists_claims_in_card_order_not_rank_order():
    table = build_handle_table([])
    context = _weigh_context([_scored("C1", support=3), _scored("C2", support=1)], table)
    lines = [line for line in context.splitlines() if line.startswith(("C1:", "C2:"))]
    assert [line.split(":")[0] for line in lines] == ["C1", "C2"]

    flipped = _weigh_context([_scored("C1", support=1), _scored("C2", support=3)], table)
    lines = [line for line in flipped.splitlines() if line.startswith(("C1:", "C2:"))]
    assert [line.split(":")[0] for line in lines] == ["C1", "C2"]


def test_weigh_context_names_the_strongest_claim_by_its_card_label():
    table = build_handle_table([])
    context = _weigh_context([_scored("C1", support=1), _scored("C2", support=3)], table)
    verdict = next(line for line in context.splitlines() if line.startswith("VERDICT:"))
    assert "C2 leads on the evidence tally" in verdict
    assert "Name C2, and no other claim" in verdict
    assert "RANKING, strongest first: C2 (+3 / -0), C1 (+1 / -0)" in context


def test_weigh_context_reports_a_tie_instead_of_inventing_a_leader():
    table = build_handle_table([])
    context = _weigh_context([_scored("C1", support=1), _scored("C2", support=1)], table)
    verdict = next(line for line in context.splitlines() if line.startswith("VERDICT:"))
    assert "C1 and C2 are tied on the evidence tally" in verdict
    assert "Do not name a single leader" in verdict


def test_weigh_context_never_scores_an_ungrounded_claim_as_zero():
    table = build_handle_table([])
    ungrounded = _scored("C2", support=0, attack=0)
    context = _weigh_context([_scored("C1", support=2), ungrounded], table)
    line = next(line for line in context.splitlines() if line.startswith("C2:"))
    assert "ungrounded" in line and "NOT refuted" in line
    assert "0%" not in line
    assert "Unranked because no evidence bore on them: C2" in context
    verdict = next(line for line in context.splitlines() if line.startswith("VERDICT:"))
    assert "C1 is the only net-supported claim" in verdict


def test_weigh_context_declares_no_leader_when_nothing_is_grounded():
    table = build_handle_table([])
    context = _weigh_context(
        [_scored("C1", support=0, attack=0), _scored("C2", support=0, attack=0)], table
    )
    verdict = next(line for line in context.splitlines() if line.startswith("VERDICT:"))
    assert "no claim is grounded" in verdict
    assert "Do not name a leading claim" in verdict
    assert "RANKING" not in context


def test_weigh_context_crowns_no_leader_when_every_claim_is_net_negative():
    table = build_handle_table([])
    context = _weigh_context(
        [_scored("C1", support=1, attack=2), _scored("C2", support=0, attack=3)], table
    )
    verdict = next(line for line in context.splitlines() if line.startswith("VERDICT:"))
    assert "no claim is net-supported" in verdict
    assert "Do not name a leading claim" in verdict
    assert "RANKING, strongest first: C1 (+1 / -2), C2 (+0 / -3)" in context


def test_weigh_payload_labels_match_scoring_order():
    args = [_argument("supports"), _argument("opposes")]
    table = build_handle_table(args)
    components = [_claim_of(args[0]), _claim_of(args[1])]
    scored = [
        _score_hypothesis(
            AuthoredClaimInput(id=f"H{i}", text=f"claim {i}"),
            f"C{i}",
            components,
            [_judgment(Stance.SUPPORT), _judgment(Stance.ATTACK)],
            table,
        )
        for i in (1, 2)
    ]
    assert [_hypothesis_summary(h)["label"] for h in scored] == ["C1", "C2"]


async def test_retrieve_evidence_drops_restatements_of_the_hypothesis(monkeypatch):
    hypothesis_text = "In adults aged 50 to 69 years the benefits outweigh the harms."
    bearing = "A measured finding about bleeding risk in older adults."
    restated = _argument(hypothesis_text, grounds=[bearing])
    elsewhere = _model(
        id=uuid.uuid4(),
        segment=SimpleNamespace(text="elsewhere"),
        claims=[],
        qualifiers=[],
        grounds=[
            SimpleNamespace(id=uuid.uuid4(), text=hypothesis_text, grounds_type="statistical")
        ],
        warrants=[],
        backings=[],
        rebuttals=[],
    )

    async def fake_search(text, corpus_id, kinds, embedding_repo, search_repo, limit):
        return [_claim_of(restated), _grounds_of(restated), _grounds_of(elsewhere)]

    async def fake_load(ids, session):
        by_id = {restated.id: restated, elsewhere.id: elsewhere}
        return [by_id[i] for i in ids if i in by_id]

    monkeypatch.setattr(retrieval, "component_search", fake_search)
    monkeypatch.setattr(retrieval, "load_arguments", fake_load)
    monkeypatch.setattr(retrieval, "SearchRepository", lambda session: object())

    ctx = operation_context(
        semantic_groups=[SemanticGroupInput(label="theme", argument_ids=[restated.id])]
    )

    arguments, components = await retrieve_evidence([hypothesis_text], ctx)

    assert [c.text for c in components] == [bearing]
    assert [a.id for a in arguments] == [restated.id]
    assert elsewhere.id not in {a.id for a in arguments}


async def test_retrieve_evidence_reaches_a_document_the_ranking_buries(monkeypatch):
    hypothesis_text = "The redesigned drug improves patient outcomes."
    majority = [
        _argument(
            f"the redesigned molecule variant {i} works as intended in the laboratory",
            grounds=[f"a bench measurement of variant {i} showed the expected effect in mice"],
            document_id=uuid.uuid4(),
        )
        for i in range(8)
    ]
    trial = _argument(
        "the combination does not improve clinical outcomes for the patients who received it",
        grounds=["responses were less frequent on the combination than on the drug alone"],
        document_id=uuid.uuid4(),
    )
    ranked = [hit for arg in majority for hit in (_claim_of(arg), _grounds_of(arg))]
    ranked += [_claim_of(trial), _grounds_of(trial)]

    async def fake_search(text, corpus_id, kinds, embedding_repo, search_repo, limit):
        return ranked

    async def fake_load(ids, session):
        by_id = {arg.id: arg for arg in [*majority, trial]}
        return [by_id[i] for i in ids if i in by_id]

    monkeypatch.setattr(retrieval, "component_search", fake_search)
    monkeypatch.setattr(retrieval, "load_arguments", fake_load)
    monkeypatch.setattr(retrieval, "SearchRepository", lambda session: object())

    ctx = operation_context(semantic_groups=[])

    _, components = await retrieve_evidence([hypothesis_text], ctx)

    assert trial.claims[0].id in {c.component_id for c in components}


async def test_weighed_claims_share_the_pool_evenly(monkeypatch):
    def evidence_for(claim: str) -> list[ArgumentModel]:
        return [
            _argument(f"{claim} is discussed at length in source number {i} of the corpus")
            for i in range(retrieval._POOL_LIMIT)
        ]

    evidence = {"first": evidence_for("first"), "second": evidence_for("second")}

    async def fake_search(text, corpus_id, kinds, embedding_repo, search_repo, limit):
        return [_claim_of(argument) for argument in evidence[text]]

    async def fake_load(ids, session):
        by_id = {argument.id: argument for found in evidence.values() for argument in found}
        return [by_id[i] for i in ids]

    monkeypatch.setattr(retrieval, "component_search", fake_search)
    monkeypatch.setattr(retrieval, "load_arguments", fake_load)

    _, components = await retrieve_evidence(["first", "second"], operation_context())

    drawn = [component.text.split()[0] for component in components]
    assert drawn.count("first") == drawn.count("second") == retrieval._POOL_LIMIT // 2


def test_an_unjudged_component_stays_out_of_the_tally():
    args = [_argument("supports"), _argument("skipped by the model")]
    scored = _score_hypothesis(
        AuthoredClaimInput(id="H1", text="h"),
        "C1",
        [_claim_of(a) for a in args],
        [_judgment(Stance.SUPPORT), None],
        build_handle_table(args),
    )
    assert (scored.support_count, scored.attack_count, scored.neutral_count) == (1, 0, 0)
    assert len(scored.pieces) == 1


def test_weigh_context_shows_how_each_piece_bears_on_each_claim():
    args = [_argument("the shared finding")]
    table = build_handle_table(args)
    scored = [
        _score_hypothesis(
            AuthoredClaimInput(id=label, text=label),
            label,
            [_claim_of(args[0])],
            [_judgment(stance)],
            table,
        )
        for label, stance in (("C1", Stance.SUPPORT), ("C2", Stance.ATTACK))
    ]
    context = _weigh_context(scored, table)
    assert "A1.C (claim): the shared finding [C1 support, C2 attack]" in context
