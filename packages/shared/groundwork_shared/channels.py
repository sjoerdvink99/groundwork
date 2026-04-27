RUN_HEARTBEAT_TTL_SECONDS = 600


def run_progress_channel(run_id: str) -> str:
    return f"pipeline:{run_id}:progress"


def run_heartbeat_key(run_id: str) -> str:
    return f"pipeline:{run_id}:alive"
