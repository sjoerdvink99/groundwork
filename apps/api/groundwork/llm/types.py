from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class LlmMessage:
    role: Literal["system", "user", "assistant"]
    content: str = ""

    def to_openai(self) -> dict[str, str]:
        return {"role": self.role, "content": self.content}
