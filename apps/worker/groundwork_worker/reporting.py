from typing import Protocol


class StageReporter(Protocol):
    def start(self, stage: str, total: int) -> None: ...

    def advance(self, detail: str) -> None: ...

    def finish(self, summary: str) -> None: ...


class SilentReporter:
    def start(self, stage: str, total: int) -> None:
        return

    def advance(self, detail: str) -> None:
        return

    def finish(self, summary: str) -> None:
        return
