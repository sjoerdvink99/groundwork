from enum import StrEnum

from groundwork_shared.enums import OperationType, UseCase
from groundwork_shared.llm import LlmMessage

from groundwork.agents.outcome import OperationOutcome


class Persona(StrEnum):
    ANALYST = "analyst"
    EVALUATOR = "evaluator"
    GENERATOR = "generator"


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

_PERSONA_STANCE: dict[Persona, str] = {
    Persona.ANALYST: "READ — you map argument structure into coherent text (summarize, trace, compare).",
    Persona.EVALUATOR: "JUDGE — you detect gaps and measure robustness.",
    Persona.GENERATOR: "BUILD — you extend the Toulmin structure with new components.",
}

_NARRATION_SYSTEM = """\
<role>
{persona} agent in Groundwork — a visual analytics system for Toulmin argumentation structures.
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

_SYNTHESIS_NUDGE = (
    "Write the grounded answer now. Lead with the finding, in 2-5 short sentences (or at most "
    "5 tight bullets when comparing items). Never go through the evidence item by item. Name "
    "only the two or three components that matter most on each side. The analyst already sees the computed figures on "
    "the result card - interpret them, do not restate them. No preamble, no headings, no "
    "closing summary. Cite each component inline with its handle in square brackets, e.g. "
    "[A1.W] for a specific component or [A1] for the whole argument. Use only handles that "
    "appear in the context above; never invent handles."
)

_INQUIRE_NUDGE = (
    "Answer the analyst's question now, grounded strictly in the arguments above. Be concise: "
    "a few tight sentences, or at most 5 short numbered steps when the question asks for a plan. "
    "No preamble, no restating the question, no closing summary. Back every point you make with "
    "an inline citation to the specific component it rests on, in square brackets - [A1.W] for a "
    "component, [A1] for a whole argument; an answer with no citations is not acceptable. Use "
    "only handles that appear in the context above; never invent one. If the arguments do not "
    "address the question, say so in one sentence instead of guessing."
)


def _system(persona: Persona, use_case: UseCase) -> str:
    return _NARRATION_SYSTEM.format(
        persona=persona.value.capitalize(),
        stance=_PERSONA_STANCE[persona],
        use_case_block=USE_CASE_PROMPTS[use_case],
        citation_rules=_CITATION_RULES,
    )


def _objective(operation: OperationType, query: str, hint: str | None) -> str:
    if operation == OperationType.INQUIRE:
        return f"Question: {hint or query}"
    direction = f"\n\nDirection: {hint}" if hint else ""
    return f"Operation: {operation.value}\n\nQuery: {query}{direction}"


def narration_messages(
    persona: Persona,
    use_case: UseCase,
    operation: OperationType,
    query: str,
    hint: str | None,
    outcome: OperationOutcome,
) -> list[LlmMessage]:
    messages = [LlmMessage(role="system", content=_system(persona, use_case))]
    if outcome.include_argument_text and outcome.handles.context_text:
        messages.append(
            LlmMessage(
                role="system", content=f"Selected arguments:\n\n{outcome.handles.context_text}"
            )
        )
    if outcome.results_context:
        messages.append(
            LlmMessage(role="system", content=f"Computed results:\n\n{outcome.results_context}")
        )
    nudge = _INQUIRE_NUDGE if operation == OperationType.INQUIRE else _SYNTHESIS_NUDGE
    messages.append(LlmMessage(role="user", content=_objective(operation, query, hint)))
    messages.append(LlmMessage(role="user", content=nudge))
    return messages
