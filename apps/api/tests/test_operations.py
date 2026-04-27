import uuid
from types import SimpleNamespace
from typing import Any, cast

import groundwork.agents.operations as operations
from groundwork.agents.context import OperationContext
from groundwork.agents.handles import build_handle_table
from groundwork.agents.operations import (
    _trace_section,
    _weakness_items,
    coerce_claim_candidates,
    coerce_completion_candidates,
    coerce_rebuttal_candidates,
    compute_summary,
    compute_trace,
    run_inquiry,
)
from groundwork.repositories.models import ArgumentModel


def _model(**kwargs: object) -> ArgumentModel:
    return cast(ArgumentModel, SimpleNamespace(**kwargs))


def _component(text: str, **kwargs: object) -> Any:
    return SimpleNamespace(id=uuid.uuid4(), text=text, **kwargs)


def _argument(*, with_backing: bool = True) -> ArgumentModel:
    return _model(
        id=uuid.uuid4(),
        segment=SimpleNamespace(text="span"),
        claims=[_component("The claim", claim_type="empirical", topic_cluster_id=None)],
        qualifiers=[_component("usually", strength="moderate")],
        grounds=[_component("Ground", grounds_type="statistical")],
        warrants=[_component("Because X", warrant_type="causal")],
        backings=[_component("Backing")] if with_backing else [],
        rebuttals=[],
    )


def test_compute_trace_builds_chain_and_linchpin():
    arg = _argument()
    robustness = {
        str(arg.id): {"load_bearing": [{"type": "grounds", "reason": "rests on a single ground"}]}
    }
    chains = compute_trace([arg], robustness)

    assert len(chains) == 1
    chain = chains[0]
    assert chain["claim_text"] == "The claim"
    assert chain["warrant_type"] == "causal"
    assert chain["has_backing"] is True
    assert chain["linchpin_type"] == "grounds"
    assert chain["roles"] == ["grounds", "warrant", "backing", "qualifier"]


def test_compute_trace_marks_missing_role_without_backing():
    arg = _argument(with_backing=False)
    chains = compute_trace([arg], {})
    assert chains[0]["has_backing"] is False
    assert "backing" not in chains[0]["roles"]
    assert chains[0]["linchpin_type"] is None


def test_trace_section_uses_handles():
    arg = _argument()
    table = build_handle_table([arg])
    chains = compute_trace([arg], {})
    section = _trace_section(chains, table)
    assert "A1:" in section
    assert "warrant (causal)" in section


def test_compute_summary_falls_back_to_claim_type_without_clusters():
    empirical = _argument()
    normative = _argument()
    normative.claims = [_component("A norm", claim_type="normative", topic_cluster_id=None)]
    table = build_handle_table([empirical, normative])

    themes = compute_summary([empirical, normative], table, {})

    labels = {t["label"] for t in themes}
    assert labels == {"empirical", "normative"}
    empirical_theme = next(t for t in themes if t["label"] == "empirical")
    claim = empirical_theme["claims"][0]
    assert claim["handle"] == "A1"
    assert claim["grounds_count"] == 1
    assert claim["backed"] is True
    assert claim["has_warrant"] is True


def test_compute_summary_prefers_topic_cluster_labels():
    cluster_id = uuid.uuid4()
    clustered = _argument()
    clustered.claims[0].topic_cluster_id = cluster_id
    unclustered = _argument()
    table = build_handle_table([clustered, unclustered])

    themes = compute_summary([clustered, unclustered], table, {cluster_id: "Export controls"})

    labels = {t["label"] for t in themes}
    assert labels == {"Export controls", "empirical"}


def test_coerce_claim_candidates_maps_numbers_to_handles():
    evidence = [("A1.G1", "ev one"), ("A2.B1", "ev two")]
    parsed = [
        {"text": "A claim", "warrant": "because", "supporting": [1, 2, 9, "x"]},
        {"text": "", "supporting": [1]},
    ]
    candidates = coerce_claim_candidates(parsed, evidence)
    assert len(candidates) == 1
    assert candidates[0]["supporting"] == ["A1.G1", "A2.B1"]


def test_coerce_rebuttal_candidates_validates_level_target_and_grounding():
    parsed = [
        {
            "text": "The data is stale.",
            "attack_level": "GROUNDS",
            "target": "a2",
            "grounded_in": [1, 5],
        },
        {"text": "Wrong inference.", "attack_level": "sideways", "target": "A9"},
        {"text": ""},
    ]
    candidates = coerce_rebuttal_candidates(parsed, ["A1", "A2"], ["A3"])
    assert len(candidates) == 2
    assert candidates[0]["text"] == "The data is stale."
    assert candidates[0]["attack_level"] == "grounds"
    assert candidates[0]["target"] == "A2"
    assert candidates[0]["grounded_in"] == ["A3"]
    assert candidates[0]["kind"] == "rebuttal"
    assert candidates[0]["links"][0] == {
        "relation": "REBUTS",
        "source": "rebuttal",
        "target": "grounds",
        "handle": "A2",
    }
    assert candidates[0]["links"][1] == {
        "relation": "DRAWS_ON",
        "source": "rebuttal",
        "target": "claim",
        "handle": "A3",
    }
    assert candidates[1]["attack_level"] == "claim"
    assert candidates[1]["target"] == "A1"
    assert candidates[1]["grounded_in"] == []


def test_coerce_completion_candidates_fills_each_gap_once_with_typed_components():
    arg = _argument()
    table = build_handle_table([arg])
    gaps = [
        {"argument_id": str(arg.id), "gap_type": "missing_warrant", "description": "no warrant"},
        {"argument_id": str(arg.id), "gap_type": "unaddressed_rebuttal", "description": "open"},
    ]
    parsed = [
        {"gap": 1, "text": "General rule.", "rationale": "links grounds to claim"},
        {"gap": 1, "text": "Duplicate draft."},
        {"gap": 2, "text": "Unless the rebuttal holds."},
        {"gap": 7, "text": "Out of range."},
        {"gap": "x", "text": "Bad index."},
    ]
    candidates = coerce_completion_candidates(parsed, gaps, table)
    assert len(candidates) == 2
    assert candidates[0]["component_type"] == "warrant"
    assert candidates[0]["for_handle"] == "A1"
    assert candidates[0]["gap_type"] == "missing_warrant"
    assert candidates[1]["component_type"] == "qualifier"
    assert candidates[1]["text"] == "Unless the rebuttal holds."


def test_weakness_items_rank_by_category():
    arg = _argument()
    table = build_handle_table([arg])
    aid = str(arg.id)
    gaps = [
        {"argument_id": aid, "gap_type": "missing_backing", "description": "no backing"},
        {"argument_id": aid, "gap_type": "unaddressed_rebuttal", "description": "open rebuttal"},
    ]
    robustness = [
        {
            "argument_id": aid,
            "robustness": "exposed",
            "load_bearing": [{"type": "warrant", "reason": "no warrant links grounds to claim"}],
        }
    ]
    counters = [{"argument_id": str(uuid.uuid4()), "claim_text": "opposing view"}]

    items = _weakness_items(gaps, robustness, counters, table)

    ranks = [it["rank"] for it in items]
    assert ranks == sorted(ranks)
    kinds = [it["kind"] for it in items]
    assert kinds[0] == "gap"  # the unaddressed rebuttal ranks first
    assert "linchpin" in kinds and "counter" in kinds
    linchpin = next(it for it in items if it["kind"] == "linchpin")
    assert linchpin["component_type"] == "warrant"


def test_weakness_items_skip_robust_arguments():
    arg = _argument()
    table = build_handle_table([arg])
    robustness = [{"argument_id": str(arg.id), "robustness": "supported", "load_bearing": []}]
    items = _weakness_items([], robustness, [], table)
    assert items == []


async def test_run_inquiry_without_selection_retrieves_and_writes_no_structure(monkeypatch):
    first = _argument()
    second = _argument()

    async def fake_search(question, corpus_id, embedding_repo, limit):
        assert question == "How should we proceed?"
        return [first.id, second.id]

    async def fake_load(ids, ctx):
        by_id = {first.id: first, second.id: second}
        return [by_id[i] for i in ids if i in by_id]

    monkeypatch.setattr(operations, "semantic_search", fake_search)
    monkeypatch.setattr(operations, "load_arguments", fake_load)

    ctx = cast(
        OperationContext,
        SimpleNamespace(
            corpus_id=uuid.uuid4(),
            embedding_repo=object(),
            selected_argument_ids=[],
        ),
    )

    outcome = await run_inquiry(ctx, "How should we proceed?")

    assert outcome.payload is not None
    assert outcome.payload["type"] == "inquire"
    assert outcome.payload["question"] == "How should we proceed?"
    assert "kind" not in outcome.payload and "candidates" not in outcome.payload
    handles = [s["handle"] for s in outcome.payload["sources"]]
    assert handles == ["A1", "A2"]
    assert outcome.argument_ids == [first.id, second.id]
    assert outcome.handles.context_text


async def test_run_inquiry_with_a_selection_grounds_only_in_it(monkeypatch):
    selected = _argument()

    async def fail_search(*args, **kwargs):
        raise AssertionError("a selection must not trigger retrieval")

    async def fake_load(ids, ctx):
        return [selected] if selected.id in ids else []

    monkeypatch.setattr(operations, "semantic_search", fail_search)
    monkeypatch.setattr(operations, "load_arguments", fake_load)

    ctx = cast(
        OperationContext,
        SimpleNamespace(
            corpus_id=uuid.uuid4(),
            embedding_repo=object(),
            selected_argument_ids=[selected.id],
        ),
    )

    outcome = await run_inquiry(ctx, "How should we proceed?")

    assert outcome.payload is not None
    assert [s["handle"] for s in outcome.payload["sources"]] == ["A1"]
    assert outcome.argument_ids == [selected.id]


async def test_run_inquiry_empty_pool_still_returns_a_grounded_answer_context(monkeypatch):
    async def empty_search(*args, **kwargs):
        return []

    async def empty_load(ids, ctx):
        return []

    monkeypatch.setattr(operations, "semantic_search", empty_search)
    monkeypatch.setattr(operations, "load_arguments", empty_load)

    ctx = cast(
        OperationContext,
        SimpleNamespace(
            corpus_id=uuid.uuid4(),
            embedding_repo=object(),
            selected_argument_ids=[],
        ),
    )

    outcome = await run_inquiry(ctx, "anything at all")

    assert outcome.payload is not None
    assert outcome.payload["sources"] == []
    assert outcome.argument_ids == []
    assert "No arguments" in outcome.results_context


async def test_run_inquiry_survives_a_retrieval_failure(monkeypatch):
    async def boom_search(*args, **kwargs):
        raise RuntimeError("qdrant down")

    async def fake_load(ids, ctx):
        return []

    monkeypatch.setattr(operations, "semantic_search", boom_search)
    monkeypatch.setattr(operations, "load_arguments", fake_load)

    ctx = cast(
        OperationContext,
        SimpleNamespace(
            corpus_id=uuid.uuid4(),
            embedding_repo=object(),
            selected_argument_ids=[],
        ),
    )

    outcome = await run_inquiry(ctx, "a question the search cannot answer")

    assert outcome.payload is not None
    assert outcome.payload["sources"] == []
    assert outcome.argument_ids == []
    assert "No arguments" in outcome.results_context
