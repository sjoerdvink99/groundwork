import json
from collections.abc import AsyncGenerator
from typing import Any

from groundwork.infrastructure.redis import get_redis


async def redis_sse_stream(channel: str) -> AsyncGenerator[dict[str, Any], None]:
    redis = get_redis()
    pubsub = redis.pubsub()
    await pubsub.subscribe(channel)

    try:
        while True:
            message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=30.0)
            if message is None:
                yield {"event": "ping", "data": ""}
                continue

            try:
                data = json.loads(message["data"])
            except (json.JSONDecodeError, TypeError):
                continue

            yield {"event": data.get("event", "message"), "data": json.dumps(data)}

            if data.get("event") in ("pipeline_done", "error"):
                break
    finally:
        await pubsub.unsubscribe(channel)
        await pubsub.aclose()
