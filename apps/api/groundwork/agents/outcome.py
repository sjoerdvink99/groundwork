from dataclasses import dataclass, field
from typing import Any

from groundwork.agents.handles import HandleTable


@dataclass
class OperationOutcome:
    handles: HandleTable = field(default_factory=HandleTable)
    payload: dict[str, Any] | None = None
    results_context: str = ""
    include_argument_text: bool = True
