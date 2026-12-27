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
    "\x02": "",
    "\ufffe": "",
}


def fold(text: str) -> tuple[str, list[int]]:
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
