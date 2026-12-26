from groundwork_shared.enums import LlmProvider
from pydantic import BaseModel, Field, model_validator


class SlotRequest(BaseModel):
    provider: LlmProvider
    base_url: str = Field(default="", max_length=512)
    model: str = Field(default="", max_length=200)
    api_key: str = Field(default="", max_length=512)

    @model_validator(mode="after")
    def validate_provider_fields(self) -> "SlotRequest":
        if self.provider is LlmProvider.LOCAL:
            if not self.base_url.strip():
                raise ValueError("A local provider requires an endpoint URL.")
            if not self.model.strip():
                raise ValueError("A local provider requires a model name.")
        if self.provider is LlmProvider.CLAUDE and self.model.strip().startswith("-"):
            raise ValueError("A model name cannot start with a dash.")
        return self


class SlotStatus(BaseModel):
    provider: LlmProvider
    base_url: str
    model: str
    key_hint: str | None = None
    configured: bool


class LlmSessionStatus(BaseModel):
    extraction: SlotStatus
    workbench: SlotStatus
    openai_default_model: str
    claude_default_model: str
    claude_available: bool
    expires_in_seconds: int | None = None
