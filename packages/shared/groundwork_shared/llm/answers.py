from collections import Counter
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

_answers: ContextVar[Counter[str] | None] = ContextVar("model_answers", default=None)


@contextmanager
def count_answers() -> Iterator[Counter[str]]:
    counts: Counter[str] = Counter()
    token = _answers.set(counts)
    try:
        yield counts
    finally:
        _answers.reset(token)


def record_answer(model: str) -> None:
    counts = _answers.get()
    if counts is not None:
        counts[model] += 1
