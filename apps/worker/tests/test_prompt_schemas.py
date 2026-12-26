from groundwork_shared.llm.schema import strict_schema
from groundwork_worker.prompts.schemas import ToulminExtractionOutput


def _resolve(schema, node):
    if "$ref" in node:
        name = node["$ref"].split("/")[-1]
        return schema["$defs"][name]
    return node


def teststrict_schema_requires_all_top_level_keys():
    schema = strict_schema(ToulminExtractionOutput)
    assert set(schema["required"]) == set(schema["properties"].keys())
    assert schema["additionalProperties"] is False


def teststrict_schema_requires_fields_inside_the_arguments_array():
    schema = strict_schema(ToulminExtractionOutput)
    argument = _resolve(schema, schema["properties"]["arguments"]["items"])
    assert set(argument["required"]) == set(argument["properties"].keys())
    assert argument["additionalProperties"] is False


def teststrict_schema_requires_nested_component_fields():
    schema = strict_schema(ToulminExtractionOutput)
    argument = _resolve(schema, schema["properties"]["arguments"]["items"])
    claim = _resolve(schema, argument["properties"]["claim"])
    assert "claim_type" in claim["required"]
    assert "text" in claim["required"]
    assert "quote" in claim["required"]


def teststrict_schema_keeps_nullable_optionals():
    schema = strict_schema(ToulminExtractionOutput)
    scope = schema["properties"]["temporal_scope"]
    assert "anyOf" in scope
    assert {"type": "null"} in scope["anyOf"]


def teststrict_schema_makes_an_inferred_warrant_quote_nullable_but_required():
    schema = strict_schema(ToulminExtractionOutput)
    argument = _resolve(schema, schema["properties"]["arguments"]["items"])
    warrant = next(
        _resolve(schema, option)
        for option in argument["properties"]["warrant"]["anyOf"]
        if option.get("$ref")
    )
    assert "quote" in warrant["required"]
    assert {"type": "null"} in warrant["properties"]["quote"]["anyOf"]
