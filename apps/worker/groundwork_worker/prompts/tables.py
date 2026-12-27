from __future__ import annotations

from groundwork_shared.entities import CorpusContext

from groundwork_worker.prompts.context import build_context_block, opening_block

_READING_RULES = """READING A TABLE — obey these literally:
- Report only what a cell states. Never add, subtract, average, or rank across cells.
- Never describe a trend unless a column or row header names time, and then only across those cells.
- Attach the units and the period from the header, caption, or notes to every figure you mention.
- Note markers (e, E, NA, -, superscripts) are defined in the notes. Resolve them before reading a value; never report a marker as a number.
- If the table is truncated, read only the rows shown."""

TABLE_EXTRACTION_SYSTEM = f"""You are an expert in argumentation analysis using the Toulmin model.

You are given a table from a document, with its caption, notes, and the prose immediately around it.
A table is presented to support a point. Recover that point as a Toulmin argument in which the
table is the evidence.

{_READING_RULES}

Produce ONE argument:
- **Claim**: what the table is presented to establish. Ground it in the surrounding prose when the
  prose says what the table shows; otherwise state the strongest reading the table itself supports.
  State it as a fact about the subject. Never mention the table, the excerpt, or what is missing.
  Name the subject so that a reader who has not seen this document understands it. When a name or
  abbreviation is not common knowledge, say once in a few words what kind of thing it is.
- **Grounds**: the specific figures from the table that carry the claim, with their units and period.
- **Warrant**: the principle licensing the move from these figures to the claim (usually inferred).
- **Backing**, **Qualifier**, **Rebuttal**: only if the source states them. A qualifier is the author's own
  wording for how sure they are.

QUOTATION RULE — every component has `text` (your restatement) and `quote` (verbatim source).
- For **grounds**, the quote must be one or more table rows copied exactly as they appear, including
  the pipe characters, or the caption/note line you are reading from.
- For the **claim**, quote the surrounding prose if it states the point; if the claim is your reading
  of the table alone, quote the table row that most directly carries it.
- An inferred warrant has `quote: null`. Everything else must carry a real verbatim quote.

If the rows or columns that carry the point have no label, and the prose does not say what they are,
nobody can check the claim. Set `passage_kind` to `descriptive` and return no arguments.

If the table is purely navigational (a contents list, a tariff schedule with no argumentative point,
a list of abbreviations), set `passage_kind` to `descriptive` and return no arguments."""

TABLE_READING_SYSTEM = f"""You judge whether a table supports a specific claim.

{_READING_RULES}

Answer two things:
- `bears_on_claim`: true only if the table reports figures that speak for or against this exact
  claim. A table that is merely on the same topic does not bear on the claim.
- `reading`: if it bears, one sentence stating what the table shows in relation to the claim,
  naming the specific figures with their units and period. If it does not bear, an empty string.

Never compute across cells. Never state a figure the table does not contain."""


def build_table_extraction_prompt(
    table_markdown: str,
    caption: str,
    notes: list[str],
    section_path: list[str],
    surrounding: list[str],
    context: CorpusContext | None = None,
    opening: str = "",
) -> dict[str, str]:
    system_parts: list[str] = []
    context_block = build_context_block(context)
    if context_block:
        system_parts.append(context_block)
    system_parts.append(TABLE_EXTRACTION_SYSTEM)

    user_parts: list[str] = []
    if context and context.extraction_focus:
        user_parts.append(f"ANALYST FOCUS: {context.extraction_focus.strip()}")
    if opening:
        user_parts.append(opening_block(opening))
    if section_path:
        user_parts.append(f"SECTION: {' > '.join(section_path)}")
    if caption:
        user_parts.append(f"CAPTION: {caption}")
    user_parts.append(f"TABLE:\n{table_markdown}")
    if notes:
        user_parts.append("NOTES:\n" + "\n".join(notes))
    if surrounding:
        user_parts.append("SURROUNDING TEXT:\n" + "\n\n".join(surrounding))

    return {"system": "\n\n".join(system_parts), "user": "\n\n".join(user_parts)}


def build_table_reading_prompt(
    claim: str,
    table_markdown: str,
    caption: str,
    notes: list[str],
) -> dict[str, str]:
    user_parts = [f"CLAIM: {claim}"]
    if caption:
        user_parts.append(f"CAPTION: {caption}")
    user_parts.append(f"TABLE:\n{table_markdown}")
    if notes:
        user_parts.append("NOTES:\n" + "\n".join(notes))
    return {"system": TABLE_READING_SYSTEM, "user": "\n\n".join(user_parts)}
