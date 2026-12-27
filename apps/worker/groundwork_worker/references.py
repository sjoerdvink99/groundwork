import re
from collections.abc import Sequence
from typing import Protocol

from groundwork_shared.enums import SegmentKind

_NUMBER = r"[A-Z]?[0-9]+(?:[.-][0-9]+)?"
_LABEL = (
    r"(?:(extended data|supplementa(?:ry|l))\s+)?"
    r"\b(tables?|figures?|figs?\.?|exhibits?|charts?)\s*"
)
_LABELLED_REFERENCE = re.compile(
    rf"{_LABEL}({_NUMBER}(?:[a-z]\b)?(?:\s*(?:,|and|&)\s*{_NUMBER}(?:[a-z]\b)?(?!\s*%))*)",
    re.IGNORECASE,
)
_EACH_NUMBER = re.compile(_NUMBER, re.IGNORECASE)
_DEICTIC_REFERENCE = re.compile(
    r"\b(?:the|this|following|preceding)\s+(table|figure|exhibit|chart)\b"
    r"|\b(table|figure|exhibit|chart)\s+(?:above|below)\b",
    re.IGNORECASE,
)
_CAPTION_NUMBER = re.compile(rf"^\s*{_LABEL}({_NUMBER})", re.IGNORECASE)

_DEICTIC_DISTANCE = 2


class SegmentLike(Protocol):
    ordinal: int
    kind: SegmentKind
    text: str


def caption_number(caption: str) -> str | None:
    match = _CAPTION_NUMBER.match(caption or "")
    return _key(*match.groups()) if match else None


def referenced_numbers(text: str) -> set[str]:
    return {
        _key(series, kind, number)
        for series, kind, numbers in _LABELLED_REFERENCE.findall(text)
        for number in _EACH_NUMBER.findall(numbers)
    }


def _key(series: str | None, kind: str, number: str) -> str:
    name = kind.lower().rstrip(".").rstrip("s")
    name = "figure" if name == "fig" else name
    return " ".join(part for part in ((series or "").lower(), f"{name}:{number.lower()}") if part)


def has_deictic_reference(text: str) -> bool:
    return _DEICTIC_REFERENCE.search(text) is not None


def resolve_references(
    segments: Sequence[SegmentLike], captions: dict[int, str]
) -> dict[int, list[int]]:
    evidence = [segment for segment in segments if segment.kind is not SegmentKind.PROSE]
    by_number: dict[str, int] = {}
    for segment in evidence:
        number = caption_number(captions.get(segment.ordinal, ""))
        if number and number not in by_number:
            by_number[number] = segment.ordinal

    links: dict[int, list[int]] = {segment.ordinal: [] for segment in evidence}
    for segment in segments:
        if segment.kind is not SegmentKind.PROSE:
            continue
        targets = {
            by_number[number] for number in referenced_numbers(segment.text) if number in by_number
        }
        if has_deictic_reference(segment.text):
            nearest = _nearest_evidence(evidence, segment.ordinal)
            if nearest is not None:
                targets.add(nearest)
        for target in targets:
            links[target].append(segment.ordinal)
    return links


def _nearest_evidence(evidence: Sequence[SegmentLike], ordinal: int) -> int | None:
    candidates = [
        segment.ordinal
        for segment in evidence
        if abs(segment.ordinal - ordinal) <= _DEICTIC_DISTANCE
    ]
    if not candidates:
        return None
    return min(candidates, key=lambda other: (abs(other - ordinal), other))
