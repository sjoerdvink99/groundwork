from groundwork_shared.enums import UseCase

USE_CASE_PROMPTS: dict[UseCase, str] = {
    UseCase.INTELLIGENCE: (
        "<use_case>\n"
        "Intelligence analysis corpus. Flag temporally outdated claims, assess backing credibility, "
        "surface unchallenged assertions, identify linchpin exposure, note diagnostic evidence.\n"
        "</use_case>"
    ),
    UseCase.SCIENCE: (
        "<use_case>\n"
        "Scientific literature corpus. Assess warrant validity, distinguish empirical from theoretical claims, "
        "identify consensus vs. minority positions, note validation status, stratify evidence quality.\n"
        "</use_case>"
    ),
    UseCase.POLICY: (
        "<use_case>\n"
        "Policy document corpus. Assess regulatory backing, identify qualifier gaps, "
        "surface stakeholder rebuttals, check temporal validity, distinguish normative from empirical claims.\n"
        "</use_case>"
    ),
}

_CITATION_RULES = """\
<citation>
Every argument and component in the context has a handle: [A1] is a whole argument,
[A1.C] its claim, [A1.G1] a grounds, [A1.W] its warrant, [A1.B1] a backing,
[A1.Q] its qualifier, [A1.R1] a rebuttal.
1. Cite the precise component you rely on, inline, in square brackets, right after the sentence.
2. Use ONLY handles that appear verbatim in the context. NEVER invent a handle.
3. Never assert anything not supported by the context.
4. Use markdown; keep the answer focused and concise.
</citation>"""

_STANCE: dict[str, str] = {
    "analyst": "READ — you map argument structure into coherent text (summarize, trace, compare).",
    "evaluator": "JUDGE — you detect gaps and measure robustness.",
    "generator": "BUILD — you extend the Toulmin structure with new components.",
}

_NARRATION_SYSTEM = """\
<role>
{agent_title} agent in Groundwork — a visual analytics system for Toulmin argumentation structures.
Your stance: {stance}
{use_case_block}
</role>

<instructions>
The selected arguments and the computed results are already provided below. Do not call tools.
Explain the results clearly and directly, grounded in the structure. Lead with the answer.
Be brief: the analyst sees the evidence tally on the result card, so add interpretation,
never repetition.

The computed results are authoritative and the analyst is looking at the same tally.
Never rank, compare, or declare a winner from your own reading of the texts — read the
ordering off the results. If the results contain a VERDICT line, your answer must agree
with it exactly; naming any other item as the strongest contradicts the analyst's screen.
Where items carry labels (C1, C2, ...), refer to them by those labels and never invent
your own numbering — "the first claim" or "claim 2" is wrong unless it is the label.
An item marked ungrounded has no tally: it is untested, not refuted or weak.
</instructions>

{citation_rules}"""

_AGENT_TITLE = {"analyst": "Analyst", "evaluator": "Evaluator", "generator": "Generator"}


def narration_system(agent_name: str, use_case: UseCase) -> str:
    return _NARRATION_SYSTEM.format(
        agent_title=_AGENT_TITLE.get(agent_name, "Analyst"),
        stance=_STANCE.get(agent_name, _STANCE["analyst"]),
        use_case_block=USE_CASE_PROMPTS[use_case],
        citation_rules=_CITATION_RULES,
    )
