from groundwork_shared.entities import CorpusContext

from groundwork_worker.prompts.context import build_context_block, opening_block

_WITH_IMAGE = """READING A FIGURE — obey these literally:
- Report a number only if it is printed in the image or in the caption. Never estimate a value from a curve, a bar, a dot, or an axis.
- You may state a direction, such as one group staying above another, only when it is unmistakable in the image. State it without a number.
- Take units, groups, and panel letters from the axes, the legend, and the caption. Resolve significance marks such as * or ns through the caption, and never report a mark whose meaning is not given.
- If a label or number is too small or blurred to read with certainty, leave it out."""

_CAPTION_ONLY = """READING A FIGURE — obey these literally:
- You cannot see the image. You only have its caption.
- Report a result only if the caption states it. Most captions describe a method, and a method is not a finding.
- Never guess what the image shows."""

_EXTRACTION = """You are an expert in argumentation analysis using the Toulmin model.

You are given a figure from a document with its caption and the prose immediately around it. A figure
is presented to support a point. Recover that point as a Toulmin argument in which the figure is the
evidence.

{rules}

Produce ONE argument:
- **Claim**: what the figure is presented to establish. The title of the caption often states it.
  State it as a fact about the subject. Never mention the figure, the image, or what is missing.
  Name the subject so that a reader who has not seen this document understands it. When a name or
  abbreviation is not common knowledge, say once in a few words what kind of thing it is.
- **Grounds**: the specific result the figure shows that carries the claim, naming the groups, the
  outcome, and the printed values with their units.
- **Warrant**: the principle licensing the move from this result to the claim (usually inferred).
- **Backing**, **Qualifier**, **Rebuttal**: only if the source states them. A qualifier is the
  author's own wording for how sure they are.

QUOTATION RULE — every component has `text` (your restatement) and `quote` (verbatim source).
- Every quote must be copied exactly from the caption. For grounds, quote the part of the caption
  that describes the panel you read.
- An inferred warrant has `quote: null`. Everything else must carry a real verbatim quote.

If the figure is a schematic, a photograph, a timeline, or a flow diagram that reports no result, set
`passage_kind` to `descriptive` and return no arguments."""

_READING = """You judge whether a figure supports or opposes a specific claim.

{rules}

Answer two things:
- `bears_on_claim`: true only if the figure reports a result that speaks for or against this exact
  claim. A figure that is merely on the same topic, or that only shows a method or a mechanism, does
  not bear on the claim.
- `reading`: if it bears, one sentence that states the result itself, naming the groups, the outcome,
  and the printed values with their units. Write out abbreviations that the caption defines. Never
  mention the figure or the claim, and never say whether the result supports it. If it does not bear,
  an empty string."""


def _rules(has_image: bool) -> str:
    return _WITH_IMAGE if has_image else _CAPTION_ONLY


def build_figure_extraction_prompt(
    caption: str,
    has_image: bool,
    surrounding: list[str],
    context: CorpusContext | None = None,
    opening: str = "",
) -> dict[str, str]:
    system = [build_context_block(context), _EXTRACTION.format(rules=_rules(has_image))]
    user = [
        f"ANALYST FOCUS: {context.extraction_focus.strip()}"
        if context and context.extraction_focus
        else "",
        opening_block(opening) if opening else "",
        f"CAPTION: {caption}",
        "SURROUNDING TEXT:\n" + "\n\n".join(surrounding) if surrounding else "",
    ]
    return {
        "system": "\n\n".join(part for part in system if part),
        "user": "\n\n".join(part for part in user if part),
    }


def build_figure_reading_prompt(claim: str, caption: str, has_image: bool) -> dict[str, str]:
    return {
        "system": _READING.format(rules=_rules(has_image)),
        "user": f"CLAIM: {claim}\n\nCAPTION: {caption}",
    }
