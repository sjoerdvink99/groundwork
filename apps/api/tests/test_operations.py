import uuid
from types import SimpleNamespace
from typing import Any, cast

import groundwork.agents.operations.inquiry as inquiry
import pytest
from groundwork.agents.handles import build_handle_table
from groundwork.agents.operations import OPERATIONS
from groundwork.agents.operations.analysis import _trace_section, compute_summary, compute_trace
from groundwork.agents.operations.evaluation import _weakness_items
from groundwork.agents.operations.generation import (
    coerce_claim_candidates,
    coerce_completion_candidates,
    coerce_rebuttal_candidates,
)
from groundwork.agents.operations.inquiry import run_inquiry
from groundwork.domain.search import ComponentHit
from groundwork.repositories.models import ArgumentModel
from groundwork_shared.enums import OperationType

from tests.support import operation_context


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
    counters = [{"argument_id": str(uuid.uuid4()), "handle": "A2", "claim_text": "opposing view"}]

    items = _weakness_items(gaps, robustness, counters, table)

    ranks = [it["rank"] for it in items]
    assert ranks == sorted(ranks)
    kinds = [it["kind"] for it in items]
    assert kinds[0] == "gap"
    assert "linchpin" in kinds and "counter" in kinds
    linchpin = next(it for it in items if it["kind"] == "linchpin")
    assert linchpin["component_type"] == "warrant"


def test_weakness_items_skip_robust_arguments():
    arg = _argument()
    table = build_handle_table([arg])
    robustness = [{"argument_id": str(arg.id), "robustness": "supported", "load_bearing": []}]
    items = _weakness_items([], robustness, [], table)
    assert items == []


def test_every_operation_is_registered():
    assert set(OPERATIONS) == set(OperationType)


def _serve(monkeypatch, *arguments: ArgumentModel) -> None:
    async def fake_load(ids, session):
        by_id = {argument.id: argument for argument in arguments}
        return [by_id[i] for i in ids if i in by_id]

    monkeypatch.setattr(inquiry, "load_arguments", fake_load)


async def test_an_inquiry_without_a_selection_reads_what_the_corpus_offers(monkeypatch):
    first, second = _argument(), _argument()

    async def fake_search(question, corpus_id, kinds, embedding_repo, search_repo, limit):
        assert question == "How should we proceed?"
        return [
            ComponentHit(
                component_id=uuid.uuid4(), argument_id=a.id, component_type="grounds", text=""
            )
            for a in (first, first, second)
        ]

    monkeypatch.setattr(inquiry, "component_search", fake_search)
    _serve(monkeypatch, first, second)

    outcome = await run_inquiry(operation_context(hint="How should we proceed?"))

    assert outcome.payload is not None
    assert outcome.payload["question"] == "How should we proceed?"
    assert "candidates" not in outcome.payload
    assert [s["handle"] for s in outcome.payload["sources"]] == ["A1", "A2"]
    assert outcome.handles.argument_ids() == [first.id, second.id]


async def test_an_inquiry_with_a_selection_reads_only_the_selection(monkeypatch):
    selected = _argument()

    async def fail_search(*args, **kwargs):
        raise AssertionError("a selection must not trigger retrieval")

    monkeypatch.setattr(inquiry, "component_search", fail_search)
    _serve(monkeypatch, selected)

    outcome = await run_inquiry(operation_context(hint="How?", selected_argument_ids=[selected.id]))

    assert outcome.handles.argument_ids() == [selected.id]


async def test_an_inquiry_that_finds_nothing_says_so(monkeypatch):
    async def empty_search(*args, **kwargs):
        return []

    monkeypatch.setattr(inquiry, "component_search", empty_search)
    _serve(monkeypatch)

    outcome = await run_inquiry(operation_context(hint="anything at all"))

    assert outcome.payload is not None
    assert outcome.payload["sources"] == []
    assert "No arguments" in outcome.results_context


async def test_a_failed_search_is_never_reported_as_an_empty_corpus(monkeypatch):
    async def boom_search(*args, **kwargs):
        raise RuntimeError("qdrant down")

    monkeypatch.setattr(inquiry, "component_search", boom_search)
    with pytest.raises(RuntimeError):
        await run_inquiry(operation_context(hint="a question"))
