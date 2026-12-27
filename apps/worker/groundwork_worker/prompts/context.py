from __future__ import annotations

from groundwork_shared.entities import CorpusContext

from groundwork_worker.prompts.use_cases import USE_CASE_EXAMPLES, USE_CASE_TEMPORAL_GUIDANCE

_OPENING_CHARS = 3000


def document_opening(block_texts: list[str]) -> str:
    return "\n".join(block_texts)[:_OPENING_CHARS].strip()


def opening_block(opening: str) -> str:
    return (
        "DOCUMENT OPENING, for context only. Use it to understand the text below and to name what "
        f"it talks about. Never extract or quote from it.\n{opening}"
    )


def with_context(context: CorpusContext | None, body: str) -> str:
    block = build_context_block(context)
    return f"{block}\n\n{body}" if block else body


def build_context_block(context: CorpusContext | None) -> str:
    if not context:
        return ""

    parts: list[str] = ["<analysis_context>"]

    if context.use_case:
        parts.append(f"  <use_case>{context.use_case}</use_case>")

    if context.role:
        parts.append(f"  <role>{context.role}</role>")

    if context.domain:
        parts.append(f"  <domain>{context.domain}</domain>")

    if context.extraction_focus:
        parts.append(
            "  <extraction_focus>The analyst cares most about: "
            f"{context.extraction_focus}. Prioritise arguments that bear on these interests "
            "and extract their components with particular care.</extraction_focus>"
        )

    if context.custom_instructions:
        parts.append(f"  <instructions>{context.custom_instructions}</instructions>")

    parts.append("</analysis_context>")
    return "\n".join(parts)


def build_use_case_examples(context: CorpusContext | None) -> str:
    if not context or not context.use_case:
        return ""
    key = str(context.use_case)
    examples = USE_CASE_EXAMPLES.get(key, "")
    temporal = USE_CASE_TEMPORAL_GUIDANCE.get(key, "")
    return f"{temporal}\n{examples}" if temporal else examples
