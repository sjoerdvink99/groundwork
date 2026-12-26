import uuid
from typing import cast

import groundwork.services.command as service
import pytest
from fastapi import FastAPI
from groundwork.agents.command import Directive
from groundwork.domain.command import GatherResult
from groundwork.domain.search import COMPONENT_KINDS, ComponentHit
from groundwork.repositories.embedding import EmbeddingRepository
from groundwork.repositories.search import SearchRepository
from groundwork_shared.grammar import NodeKind
from httpx import ASGITransport, AsyncClient, ConnectError, Request
from openai import APIConnectionError


@pytest.mark.parametrize(
    ("kinds", "searched"), [((NodeKind.GROUNDS,), ("grounds",)), ((), COMPONENT_KINDS)]
)
async def test_gather_searches_the_kinds_that_were_asked_for(monkeypatch, kinds, searched):
    hit = ComponentHit(
        component_id=uuid.uuid4(), argument_id=uuid.uuid4(), component_type="grounds", text="t"
    )

    async def fake_interpret(utterance, provider):
        return Directive(intent="gather", reply="ok", query="toxicity", kinds=kinds)

    async def fake_search(query, corpus_id, component_types, embedding_repo, search_repo, limit):
        assert query == "toxicity"
        assert tuple(component_types) == searched
        return [hit]

    monkeypatch.setattr(service, "interpret", fake_interpret)
    monkeypatch.setattr(service, "component_search", fake_search)

    result = await service.run_command(
        uuid.uuid4(),
        "grounds about toxicity",
        cast(EmbeddingRepository, None),
        cast(SearchRepository, None),
    )
    assert isinstance(result, GatherResult)
    assert result.component_ids == [hit.component_id]


async def test_an_unreachable_model_is_reported_as_such(test_app: FastAPI, monkeypatch):
    async def down(utterance, provider):
        raise APIConnectionError(request=Request("POST", "http://model")) from ConnectError("down")

    monkeypatch.setattr(service, "interpret", down)
    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        response = await client.post(
            f"/api/v1/corpora/{uuid.uuid4()}/command", json={"utterance": "find evidence"}
        )
    assert response.status_code == 502
    assert "cannot be reached" in response.json()["detail"]
