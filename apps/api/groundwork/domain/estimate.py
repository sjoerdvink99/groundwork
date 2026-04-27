from groundwork_shared.enums import LlmProvider
from pydantic import BaseModel


class CostRange(BaseModel):
    low: float
    high: float


class ExtractionEstimate(BaseModel):
    provider: LlmProvider
    model: str
    priced: bool
    document_count: int
    unmeasured_documents: int
    char_count: int
    segments: int
    llm_calls: int
    input_tokens: int
    output_tokens: int
    currency: str = "USD"
    cost_low: float | None = None
    cost_high: float | None = None
    openai_default_model: str
    costs: dict[str, CostRange]
