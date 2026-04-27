from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../../.env", ".env"), env_file_encoding="utf-8", extra="ignore"
    )

    database_url: str = "postgresql+asyncpg://groundwork:groundwork@localhost:5433/groundwork"
    redis_url: str = "redis://localhost:6380/0"
    qdrant_url: str = "http://localhost:6333"

    minio_endpoint: str = "localhost:9010"
    minio_access_key: str = "minioadmin"
    minio_secret_key: str = "minioadmin"
    minio_bucket: str = "groundwork"
    minio_secure: bool = False

    openai_api_key: str = "ollama"
    openai_base_url: str = "http://localhost:11434/v1"
    openai_model: str = "llama3.1:8b"
    openai_embedding_model: str = "nomic-embed-text"

    openai_override_base_url: str = "https://api.openai.com/v1"
    openai_override_model: str = "gpt-4o-mini"
    llm_session_ttl_seconds: int = 3600
    worker_internal_secret: str = ""

    api_host: str = "0.0.0.0"
    api_port: int = 8000
    api_cors_origins: list[str] = ["http://localhost:5173"]

    celery_broker_url: str = "redis://localhost:6380/0"
    celery_result_backend: str = "redis://localhost:6380/1"

    agent_vector_search_threshold: float = 0.10

    agent_model: str = "llama3.1:8b"
    agent_worker_model: str = "llama3.1:8b"
    agent_max_iterations: int = 6
    agent_tool_temperature: float = 0.1
    agent_synthesis_temperature: float = 0.2
    agent_max_selected_arguments: int = 15

    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = "https://cloud.langfuse.com"

    qdrant_components_collection: str = "groundwork_components"
    qdrant_embedding_dim: int = 768

    @field_validator("api_port")
    @classmethod
    def validate_api_port(cls, v: int) -> int:
        if not (1 <= v <= 65535):
            raise ValueError("api_port must be between 1 and 65535")
        return v

    @field_validator("llm_session_ttl_seconds")
    @classmethod
    def validate_llm_session_ttl(cls, v: int) -> int:
        if v < 60:
            raise ValueError("llm_session_ttl_seconds must be at least 60")
        return v

    @model_validator(mode="after")
    def validate_embedding_dims(self) -> "Settings":
        if "text-embedding-3" in self.openai_embedding_model and self.qdrant_embedding_dim != 1536:
            raise ValueError(
                f"openai_embedding_model={self.openai_embedding_model!r} requires qdrant_embedding_dim=1536, "
                f"got {self.qdrant_embedding_dim}"
            )
        return self

    @model_validator(mode="after")
    def validate_langfuse_config(self) -> "Settings":
        if bool(self.langfuse_public_key) != bool(self.langfuse_secret_key):
            raise ValueError(
                "langfuse_public_key and langfuse_secret_key must both be set or both empty"
            )
        return self


settings = Settings()
