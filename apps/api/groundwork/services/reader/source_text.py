import re
from bisect import bisect_left
from collections.abc import Sequence
from dataclasses import dataclass
from uuid import UUID

from groundwork_shared.folding import fold

from groundwork.domain.reader import Mark, MarkedText, SourceRun

_WINDOW = 16
_STRIDE = 8
_SHORTEST_MATCH = 4
_LIGATURES = ("ffi", "ffl", "ff", "fi", "fl")
_RULE = re.compile(r"[-_=]{6,}|[\x02\ufffe\xad]")


@dataclass(frozen=True)
class Quote:
    component_id: UUID
    start: int
    end: int
    reads_figure: bool = False


@dataclass(frozen=True)
class Letters:
    chars: str
    offsets: list[int]
    spaced: list[bool]


@dataclass(frozen=True)
class SourceText:
    text: str
    origins: list[int]

    @classmethod
    def verbatim(cls, raw: str, offset: int) -> "SourceText":
        return cls(raw, list(range(offset, offset + len(raw))))

    def __add__(self, other: "SourceText") -> "SourceText":
        if not self.text or not other.text:
            return self if self.text else other
        return SourceText(
            f"{self.text} {other.text}",
            [*self.origins, other.origins[0], *other.origins],
        )

    def marked(self, quotes: Sequence[Quote]) -> MarkedText:
        if not self.text:
            return MarkedText(text="")
        first, last = self.origins[0], self.origins[-1]
        marks = [
            Mark(component_id=quote.component_id, start=start, end=end)
            for quote in quotes
            if quote.start <= last and quote.end > first
            for start, end in [self._project(quote)]
            if start < end
        ]
        return MarkedText(text=self.text, source=self._runs(), marks=marks)

    def _runs(self) -> list[SourceRun]:
        return [
            SourceRun(at=index, offset=origin)
            for index, origin in enumerate(self.origins)
            if index == 0 or origin != self.origins[index - 1] + 1
        ]

    def _project(self, quote: Quote) -> tuple[int, int]:
        start = bisect_left(self.origins, quote.start)
        end = bisect_left(self.origins, quote.end)
        while start < end and self.text[start] == " ":
            start += 1
        while end > start and self.text[end - 1] == " ":
            end -= 1
        return start, end


def join_marked(parts: Sequence[MarkedText]) -> MarkedText:
    text = ""
    source: list[SourceRun] = []
    marks: list[Mark] = []
    for part in parts:
        shift = len(text) + 1 if text else 0
        text = f"{text} {part.text}" if text else part.text
        source.extend(run.model_copy(update={"at": run.at + shift}) for run in part.source)
        marks.extend(
            mark.model_copy(update={"start": mark.start + shift, "end": mark.end + shift})
            for mark in part.marks
        )
    return MarkedText(text=text, source=source, marks=marks)


def letters_of(text: str) -> Letters:
    folded, offsets = fold(text)
    chars: list[str] = []
    kept: list[int] = []
    spaced: list[bool] = []
    after_space = False
    for char, offset in zip(folded, offsets, strict=True):
        if char == " ":
            after_space = True
            continue
        chars.append(char)
        kept.append(offset)
        spaced.append(after_space)
        after_space = False
    return Letters("".join(chars), kept, spaced)


def clean(raw: str, offset: int, printed: Letters | None = None) -> SourceText:
    inserted, removed = _spacing_repairs(raw, printed) if printed else (set[int](), set[int]())
    for rule in _RULE.finditer(raw):
        removed.update(range(*rule.span()))

    text: list[str] = []
    origins: list[int] = []
    pending_space = False
    for index, char in enumerate(raw):
        if index in removed:
            continue
        if char.isspace():
            pending_space = True
            continue
        if (pending_space or index in inserted) and text:
            text.append(" ")
            origins.append(offset + index - (1 if pending_space else 0))
        pending_space = False
        text.append(char)
        origins.append(offset + index)
    return SourceText("".join(text), origins)


def _spacing_repairs(raw: str, printed: Letters) -> tuple[set[int], set[int]]:
    letters = letters_of(raw)
    inserted: set[int] = set()
    removed: set[int] = set()
    for position, spaced in _printed_spacing(letters.chars, printed).items():
        if spaced == letters.spaced[position]:
            continue
        before, after = letters.offsets[position - 1], letters.offsets[position]
        if spaced:
            inserted.add(after)
        elif _is_stray_space(raw, before, after):
            removed.update(range(before + 1, after))
    return inserted, removed


def _printed_spacing(chars: str, printed: Letters) -> dict[int, bool]:
    if len(chars) < _SHORTEST_MATCH:
        return {}
    spacing: dict[int, bool] = {}
    for start in range(0, max(1, len(chars) - _WINDOW + _STRIDE), _STRIDE):
        window = chars[start : start + _WINDOW]
        found = printed.chars.find(window)
        if found < 0:
            continue
        for index in range(1, len(window)):
            spacing[start + index] = printed.spaced[found + index]
    return spacing


def _is_stray_space(raw: str, before: int, after: int) -> bool:
    if not (raw[before].isalpha() and raw[after].isalpha()):
        return True
    left = raw[: before + 1].rsplit(maxsplit=1)[-1].lower()
    right = raw[after : after + 3].lower()
    return left.endswith(_LIGATURES) or right.startswith(_LIGATURES)
