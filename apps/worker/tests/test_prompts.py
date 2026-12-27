from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import UseCase
from groundwork_worker.prompts import extraction
from groundwork_worker.prompts.context import build_context_block, document_opening
from groundwork_worker.prompts.extraction import BASE_SYSTEM_PROMPT, build_extraction_prompt

PASSAGE = "Rising sea temperatures accelerate coral bleaching across reef systems."


def test_no_context_yields_base_prompt_and_plain_user():
    prompt = build_extraction_prompt(PASSAGE)
    assert prompt["system"] == BASE_SYSTEM_PROMPT
    assert PASSAGE in prompt["user"]
    assert "ANALYST FOCUS" not in prompt["user"]


def test_focus_appears_in_context_block_and_user_message():
    context = CorpusContext(extraction_focus="drivers of coral bleaching")
    prompt = build_extraction_prompt(PASSAGE, context)
    assert "<extraction_focus>" in prompt["system"]
    assert "drivers of coral bleaching" in prompt["system"]
    assert prompt["user"].startswith("ANALYST FOCUS: drivers of coral bleaching")
    assert PASSAGE in prompt["user"]


def test_use_case_examples_included_within_budget():
    context = CorpusContext(use_case=UseCase.SCIENCE)
    prompt = build_extraction_prompt(PASSAGE, context)
    assert "DOMAIN-SPECIFIC EXAMPLES" in prompt["system"]
    assert BASE_SYSTEM_PROMPT in prompt["system"]


def test_examples_dropped_cleanly_when_over_budget(monkeypatch):
    monkeypatch.setattr(extraction, "_MAX_SYSTEM_TOKENS", 10)
    context = CorpusContext(use_case=UseCase.SCIENCE, extraction_focus="quantum readiness")
    prompt = build_extraction_prompt(PASSAGE, context)
    assert "DOMAIN-SPECIFIC EXAMPLES" not in prompt["system"]
    assert BASE_SYSTEM_PROMPT in prompt["system"]
    assert "<extraction_focus>" in prompt["system"]


def test_document_opening_precedes_the_passage():
    opening = document_opening(["Reefs under heat stress", "ABSTRACT", "x" * 5000])
    assert len(opening) == 3000
    user = build_extraction_prompt(PASSAGE, opening=opening)["user"]
    assert user.index("Reefs under heat stress") < user.index(PASSAGE)


def test_context_block_orders_focus_before_instructions():
    context = CorpusContext(
        extraction_focus="migration timelines",
        custom_instructions="Prefer explicit warrants.",
    )
    block = build_context_block(context)
    assert block.index("<extraction_focus>") < block.index("<instructions>")
    assert block.startswith("<analysis_context>")
    assert block.endswith("</analysis_context>")
