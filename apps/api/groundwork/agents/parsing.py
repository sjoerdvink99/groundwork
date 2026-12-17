import json
import logging
from typing import Any

logger = logging.getLogger(__name__)


def _salvage_objects(text: str, start: int) -> list[dict[str, Any]] | None:
    decoder = json.JSONDecoder()
    items: list[dict[str, Any]] = []
    cursor = start
    while True:
        brace = text.find("{", cursor)
        if brace == -1:
            break
        try:
            obj, cursor = decoder.raw_decode(text, brace)
        except json.JSONDecodeError:
            break
        if isinstance(obj, dict):
            items.append(obj)
    return items or None


def extract_json_object(text: str) -> dict[str, Any] | None:
    start = text.find("{")
    if start == -1:
        return None
    end = text.rfind("}")
    if end > start:
        try:
            parsed = json.loads(text[start : end + 1])
        except json.JSONDecodeError:
            pass
        else:
            return parsed if isinstance(parsed, dict) else None
    try:
        obj, _ = json.JSONDecoder().raw_decode(text, start)
    except json.JSONDecodeError:
        return None
    return obj if isinstance(obj, dict) else None


def extract_json_array(text: str) -> list[dict[str, Any]] | None:
    start = text.find("[")
    if start == -1:
        return None
    end = text.rfind("]")
    if end > start:
        try:
            parsed = json.loads(text[start : end + 1])
        except json.JSONDecodeError:
            pass
        else:
            return parsed if isinstance(parsed, list) else None
    salvaged = _salvage_objects(text, start)
    if salvaged:
        logger.warning("json_array_truncated recovered=%d", len(salvaged))
    return salvaged


def text_field(entry: dict[str, Any], key: str) -> str:
    return str(entry.get(key) or "").strip()


def indexed_items[T](entry: dict[str, Any], key: str, items: list[T]) -> list[T]:
    raw = entry.get(key)
    if not isinstance(raw, list):
        return []
    positions = [int(n) for n in raw if isinstance(n, int | float | str) and str(n).isdecimal()]
    return [items[n - 1] for n in positions if 1 <= n <= len(items)]
