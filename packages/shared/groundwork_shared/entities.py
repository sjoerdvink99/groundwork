from pydantic import BaseModel

from groundwork_shared.enums import UseCase


class CorpusContext(BaseModel):
    use_case: UseCase | None = None
    role: str | None = None
    domain: str | None = None
    custom_instructions: str | None = None
    extraction_focus: str | None = None
