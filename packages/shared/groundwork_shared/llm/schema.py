from typing import Any

from pydantic import BaseModel


def _require_all_keys(node: dict[str, Any]) -> None:
    if node.get("type") == "object" and "properties" in node:
        node["required"] = list(node["properties"].keys())
        node.setdefault("additionalProperties", False)
    for child in node.get("properties", {}).values():
        _require_all_keys(child)
    for key in ("items", "prefixItems", "anyOf", "allOf", "oneOf"):
        value = node.get(key)
        if isinstance(value, list):
            for child in value:
                _require_all_keys(child)
        elif isinstance(value, dict):
            _require_all_keys(value)


def strict_schema(response_model: type[BaseModel]) -> dict[str, Any]:
    schema = response_model.model_json_schema()
    for definition in schema.get("$defs", {}).values():
        _require_all_keys(definition)
    _require_all_keys(schema)
    return schema
