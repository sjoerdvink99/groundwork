import re

_ELLIPSIS = re.compile(r"\s*(?:\.{3}|…)\s*")

_TRANSLATIONS = {
    "‘": "'",
    "’": "'",
    "‚": "'",
    "“": '"',
    "”": '"',
    "„": '"',
    "–": "-",
    "—": "-",
    "−": "-",
    "­": "",
    "ﬀ": "ff",
    "ﬁ": "fi",
    "ﬂ": "fl",
    "ﬃ": "ffi",
    "ﬄ": "ffl",
    " ": " ",
}

_ANCHOR_WORDS = 6


def _fold(text: str) -> tuple[str, list[int]]:
    folded: list[str] = []
    offsets: list[int] = []
    at_space = True
    for index, char in enumerate(text):
        replacement = _TRANSLATIONS.get(char, char)
        if not replacement:
            continue
        if replacement.isspace():
            if at_space:
                continue
            folded.append(" ")
            offsets.append(index)
            at_space = True
            continue
        for piece in replacement.lower():
            folded.append(piece)
            offsets.append(index)
        at_space = False
    return "".join(folded), offsets


def _fold_needle(text: str) -> str:
    folded, _ = _fold(text)
    return folded.strip()


def locate(haystack: str, needle: str) -> tuple[int, int] | None:
    if not needle or not needle.strip():
        return None
    folded, offsets = _fold(haystack)
    target = _fold_needle(needle)
    if not target:
        return None

    found = _find_span(folded, target)
    if found is None:
        found = _find_elided(folded, needle)
    if found is None:
        found = _find_by_anchors(folded, target)
    if found is None:
        return None

    start, end = found
    return offsets[start], offsets[end - 1] + 1


def _find_span(folded: str, target: str) -> tuple[int, int] | None:
    position = folded.find(target)
    if position < 0:
        return None
    return position, position + len(target)


def _find_elided(folded: str, needle: str) -> tuple[int, int] | None:
    parts = [_fold_needle(part) for part in _ELLIPSIS.split(needle)]
    parts = [part for part in parts if part]
    if len(parts) < 2:
        return None
    head = _find_span(folded, parts[0])
    if head is None:
        return None
    tail_position = folded.find(parts[-1], head[1])
    if tail_position < 0:
        return None
    return head[0], tail_position + len(parts[-1])


def _find_by_anchors(folded: str, target: str) -> tuple[int, int] | None:
    words = target.split()
    if len(words) < _ANCHOR_WORDS * 2:
        return None
    head = _find_span(folded, " ".join(words[:_ANCHOR_WORDS]))
    if head is None:
        return None
    tail = " ".join(words[-_ANCHOR_WORDS:])
    tail_position = folded.find(tail, head[1])
    if tail_position < 0:
        return None
    return head[0], tail_position + len(tail)
