from typing import Protocol


class Reporter(Protocol):
    def step(self, text: str) -> None: ...

    def progress(self, done: int, total: int) -> None: ...


def plural(count: int, singular: str, many: str | None = None) -> str:
    return f"{count} {singular if count == 1 else many or f'{singular}s'}"
