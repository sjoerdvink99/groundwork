from __future__ import annotations

from groundwork_shared.entities import CorpusContext

from groundwork_worker.prompts.context import opening_block, with_context

_FIGURE_RULE = (
    "\n\nThe figure that the source text describes is attached and is part of the source. A value "
    "printed in the figure counts as stated. A value that can only be estimated from a curve, a "
    "bar, or an axis does not count, and a statement that gives one is not grounded."
)


def build_grounding_prompt(
    grounds_text: str,
    source_text: str,
    context: CorpusContext | None = None,
    opening: str = "",
    has_figure: bool = False,
) -> dict[str, str]:
    return {
        "system": with_context(
            context,
            "You are an expert fact-checker. Determine whether the grounds statement is "
            "accurately grounded in the source text. Return is_grounded (true/false), the "
            "supporting passages you relied on, and a brief reasoning.\n\n"
            "If the grounds text contains any specific numbers, percentages, statistics, "
            "or categorical claims (majority/minority/all/none), verify that each one appears "
            "with the same value and direction in the source text. If any quantitative value "
            "is inaccurate or inverted, set is_grounded to false, set quantitative_check_passed "
            "to false, and note the discrepancy in reasoning.\n\n"
            "The document opening only confirms what a name or abbreviation refers to. Every "
            "finding must be in the source text." + (_FIGURE_RULE if has_figure else ""),
        ),
        "user": (
            f"{opening_block(opening)}\n\n"
            f"Source text:\n{source_text}\n\n"
            f"Grounds statement: {grounds_text}\n\n"
            "Is this grounds statement supported by the source text?"
        ),
    }
