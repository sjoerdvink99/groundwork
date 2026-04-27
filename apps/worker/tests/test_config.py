from groundwork_worker.config import PipelineConfig, get_config


def test_pipeline_config_defaults() -> None:
    config = PipelineConfig()
    assert config.model == "llama3.1:8b"
    assert config.reasoning_model == "llama3.1:8b"
    assert config.embedding_model == "nomic-embed-text"
    assert config.hdbscan_min_cluster_size > 0
    assert config.relate_concurrency > 0


def test_pipeline_config_from_env() -> None:
    config = PipelineConfig.from_env()
    assert isinstance(config, PipelineConfig)
    assert config.model == "llama3.1:8b"


def test_get_config_is_singleton() -> None:
    config1 = get_config()
    config2 = get_config()
    assert config1 is config2


def test_pipeline_config_thresholds_in_unit_interval() -> None:
    config = PipelineConfig()
    assert 0.0 <= config.warrant_similarity_threshold <= 1.0
    assert 0.0 <= config.relate_similarity_threshold <= 1.0
    assert 0.0 <= config.relate_confidence_threshold <= 1.0
