from __future__ import annotations

from groundwork_shared.entities import CorpusContext

from groundwork_worker.prompts.context import (
    build_context_block,
    build_use_case_examples,
    opening_block,
)

BASE_SYSTEM_PROMPT = """You are an expert in argumentation analysis using the Toulmin model.

You are given one passage from a document. Classify it, then extract every distinct argument it makes.

STEP 1 — Classify the passage with `passage_kind`:
- argumentative: asserts something and offers reasons or evidence for it
- descriptive: reports facts, definitions, or context without arguing for a conclusion
- procedural: describes methods, steps, or how something is done
- background: motivating or historical framing with no assertion of the author's own
- boilerplate: front matter, disclaimers, contact details, navigation, reference lists

Only `argumentative` passages yield arguments. For every other kind return an empty `arguments` list.

STEP 2 — For an argumentative passage, return one entry in `arguments` per DISTINCT claim.
Most passages make exactly one claim. Return two or three only when the passage genuinely asserts
separate conclusions — not when one claim is restated, elaborated, or hedged. Never split a single
claim's evidence across multiple arguments.

The six Toulmin components:
1. **Claim**: the conclusion being asserted
2. **Grounds**: the specific evidence, data, or facts offered for that claim
3. **Warrant**: the general principle licensing the move from grounds to claim (usually implicit — infer and state it)
4. **Backing**: support for the warrant itself (prior research, theory, authority)
5. **Qualifier**: the epistemic strength marker (certainly, probably, may, ...)
6. **Rebuttal**: conditions under which the warrant fails or the claim does not hold

---

QUOTATION RULE — this is the most important instruction and is checked automatically.

Every component has BOTH a `text` field and a `quote` field.
- `text` is your own clear, self-contained restatement of the component.
- `quote` is a span copied **verbatim, character for character, from the passage above**.

The quote must be a contiguous run of the passage. Do not paraphrase, correct, reorder, or
normalise it. Do not add words. Do not quote from your own `text`. If the span you want is
interrupted, join the two ends with `…` and copy each end exactly.

Choose the shortest span that carries the component — usually one clause or sentence.

The ONE exception: a warrant with `extraction_method: "inferred"` is by definition not stated in
the passage, so its `quote` must be `null`. If the warrant IS stated in the passage, set
`extraction_method: "explicit"` and quote it. Every other component always has a real quote.

The quote of a claim is the words in which the author states the conclusion, not the evidence for it.

If you cannot find a verbatim span for a component, omit that component entirely rather than
inventing a quote.

---

Component guidelines:
- Every `text` is read alone, next to components from other documents. Name its subject so that a reader who has not seen this document understands it. Replace "the drug", "the agency", or "this approach" with what it is. When a claim, grounds, or rebuttal uses a name or abbreviation that is not common knowledge, say once in a few words what kind of thing it is, for example "apixaban, an oral blood thinner,". Take that only from the passage or the document opening.
- A claim is one sentence with one assertion. Leave its evidence, its strength, and your own comments out of it. A claim whose evidence is not in this passage is not an argument, so leave it out.
- Grounds state what was found, measured, or observed. A description of what was done ("cells were isolated", "affinity was measured") is not grounds. Give the result, with its figures.
- A warrant is one general principle in one sentence that would still make sense without this passage. Do not repeat the findings in it.
- A qualifier is the author's own wording that marks how sure they are. `text` is only those words, for example "suggesting" or "clearly demonstrated". `strength` says how sure those words sound: strong ("demonstrates", "clearly"), moderate ("indicates", "consistent with"), weak ("suggests", "appears to"), hedged ("could", "may", "we propose"). Words for size or scope, such as "substantially" or "uniformly", are part of the claim and not a qualifier. If the author states the claim without wording for sureness, return null.
- Before you finish, look for rebuttals: exceptions, limits, contrary results, and conditions the author states, often after "however", "although", "only", "except", or "but". Return only those the passage states. Never add your own objections or calls for further research.
- The passage comes from a PDF, so a symbol can be damaged. "K d 5 280 nM" means "Kd = 280 nM". Copy the damage in `quote`. In `text`, leave out any relation you cannot read with certainty, and do not mention the damage.
- Classify claim type: empirical (facts/phenomena), normative (values/ought), methodological (research design), or interpretive (synthesises or interprets other claims). Interpretive claims use language like "across studies", "the literature suggests", "on balance" — do not call these empirical.
- Classify grounds type: statistical, observational, experimental, theoretical, or anecdotal.
- Classify warrant type: causal, analogical, authoritative, sign, statistical, or definitional.
- Always give a warrant a `reasoning_trace` explaining the inferential step from grounds to claim.

BACKING vs GROUNDS — this distinction is critical:
- GROUNDS is specific evidence for this particular CLAIM: what was measured, observed, or reported.
- BACKING is what makes the WARRANT acceptable as a general principle: theory, authority, prior work.
- "Smith et al. found X", where X is evidence for the claim → GROUNDS.
- "This approach is grounded in Rawlsian theory" → BACKING.

TEMPORAL ANALYSIS — return one `temporal_scope` for the passage:
- temporal_narrative: 1-2 sentences placing the passage in time
- claim_valid_from_year / claim_valid_until_year: when the claim became assertable / was superseded (null if unknown or universal)
- warrant_valid_from_year / warrant_valid_until_year: the same for the warrant's principle
- temporal_scope_text: the exact temporal language from the passage, if any (e.g. "as of 2022")

---

EXAMPLE — argumentative passage with one claim.

Passage:
"A randomized controlled trial across 12 countries found that childhood vaccination programs
achieving 95% coverage reduced measles incidence by 98% compared with unvaccinated populations.
Widespread immunization therefore effectively eliminates endemic transmission, although waning
immunity could restore susceptibility."

Extraction:
- passage_kind: argumentative
- Claim — text: "Childhood vaccination at 95% coverage eliminates endemic measles transmission"; quote: "Widespread immunization therefore effectively eliminates endemic transmission"; claim_type: empirical
- Grounds — text: "An RCT across 12 countries found 95% coverage cut measles incidence by 98% versus unvaccinated populations"; quote: "A randomized controlled trial across 12 countries found that childhood vaccination programs achieving 95% coverage reduced measles incidence by 98% compared with unvaccinated populations"; grounds_type: experimental
- Warrant — text: "Coverage above the herd immunity threshold protects susceptible individuals and breaks transmission chains"; quote: null; warrant_type: causal; extraction_method: inferred; reasoning_trace: "The trial reports a coverage-to-incidence effect; the move to elimination assumes population-level immunity interrupts transmission."
- Qualifier — text: "effectively"; quote: "effectively"; strength: moderate
- Rebuttal — text: "Waning vaccine immunity could restore susceptibility at high coverage"; quote: "although waning immunity could restore susceptibility"; rebuttal_type: undercutting

EXAMPLE — non-argumentative passage.

Passage:
"This report was prepared by the Office of Technology Assessment. Questions may be directed to the
address on the inside cover. Figures are current as of publication."

Extraction:
- passage_kind: boilerplate
- arguments: []

---

Be precise. Prefer omitting a component to guessing one."""

_MAX_SYSTEM_TOKENS = 3500
_APPROX_CHARS_PER_TOKEN = 4


def _estimate_tokens(text: str) -> int:
    return len(text) // _APPROX_CHARS_PER_TOKEN


def _build_system(context: CorpusContext | None) -> str:
    context_block = build_context_block(context)
    use_case_examples = build_use_case_examples(context)

    parts: list[str] = []
    if context_block:
        parts.append(context_block)
    parts.append(BASE_SYSTEM_PROMPT)

    if use_case_examples:
        with_examples = parts + [f"DOMAIN-SPECIFIC EXAMPLES for this corpus:\n{use_case_examples}"]
        candidate = "\n\n".join(with_examples)
        if _estimate_tokens(candidate) <= _MAX_SYSTEM_TOKENS:
            return candidate

    return "\n\n".join(parts)


def build_extraction_prompt(
    text: str,
    context: CorpusContext | None = None,
    section_path: list[str] | None = None,
    opening: str = "",
) -> dict[str, str]:
    user_parts: list[str] = []
    if context and context.extraction_focus:
        user_parts.append(
            f"ANALYST FOCUS: {context.extraction_focus.strip()}\n"
            "If this passage argues something that bears on the focus, extract it with "
            "particular care and completeness. Still extract any other well-formed argument "
            "the passage contains."
        )
    if opening:
        user_parts.append(opening_block(opening))
    if section_path:
        user_parts.append(f"SECTION: {' > '.join(section_path)}")
    user_parts.append(f"Extract the Toulmin argument structure from this passage:\n\n{text}")

    return {
        "system": _build_system(context),
        "user": "\n\n".join(user_parts),
    }
