import os

from pydantic import BaseModel


class PipelineConfig(BaseModel):
    model: str = "llama3.1:8b"
    reasoning_model: str = "llama3.1:8b"
    claude_model: str = "claude-sonnet-5-6"
    embedding_model: str = "nomic-embed-text"
    warrant_similarity_threshold: float = 0.75
    relate_similarity_threshold: float = 0.8
    relate_confidence_threshold: float = 0.6
    hdbscan_min_cluster_size: int = 4
    cluster_umap_components: int = 10
    ground_context_blocks: int = 2
    extract_concurrency: int = 6
    verify_concurrency: int = 6
    ground_concurrency: int = 6
    relate_concurrency: int = 10
    relate_max_pairs: int = 600
    community_min_size: int = 3
    max_arguments_per_segment: int = 3
    corefer_similarity_threshold: float = 0.9
    corefer_max_pairs: int = 400

    @classmethod
    def from_env(cls) -> "PipelineConfig":
        return cls(
            model=os.getenv("OPENAI_MODEL", "llama3.1:8b"),
            reasoning_model=os.getenv("OPENAI_REASONING_MODEL", "llama3.1:8b"),
            claude_model=os.getenv("CLAUDE_MODEL", "claude-sonnet-5-6"),
            embedding_model=os.getenv("OPENAI_EMBEDDING_MODEL", "nomic-embed-text"),
            warrant_similarity_threshold=float(os.getenv("WARRANT_SIMILARITY_THRESHOLD", "0.75")),
            relate_similarity_threshold=float(os.getenv("RELATE_SIMILARITY_THRESHOLD", "0.8")),
            relate_confidence_threshold=float(os.getenv("RELATE_CONFIDENCE_THRESHOLD", "0.6")),
            hdbscan_min_cluster_size=int(os.getenv("HDBSCAN_MIN_CLUSTER_SIZE", "4")),
            cluster_umap_components=int(os.getenv("CLUSTER_UMAP_COMPONENTS", "10")),
            ground_context_blocks=int(os.getenv("GROUND_CONTEXT_BLOCKS", "2")),
            extract_concurrency=int(os.getenv("EXTRACT_CONCURRENCY", "6")),
            verify_concurrency=int(os.getenv("VERIFY_CONCURRENCY", "6")),
            ground_concurrency=int(os.getenv("GROUND_CONCURRENCY", "6")),
            relate_concurrency=int(os.getenv("RELATE_CONCURRENCY", "10")),
            relate_max_pairs=int(os.getenv("RELATE_MAX_PAIRS", "600")),
            community_min_size=int(os.getenv("COMMUNITY_MIN_SIZE", "3")),
            max_arguments_per_segment=int(os.getenv("MAX_ARGUMENTS_PER_SEGMENT", "3")),
            corefer_similarity_threshold=float(os.getenv("COREFER_SIMILARITY_THRESHOLD", "0.9")),
            corefer_max_pairs=int(os.getenv("COREFER_MAX_PAIRS", "400")),
        )


_config: PipelineConfig | None = None


def get_config() -> PipelineConfig:
    global _config
    if _config is None:
        _config = PipelineConfig.from_env()
    return _config
