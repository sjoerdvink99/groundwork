from httpx import AsyncClient


async def test_health_returns_ok(test_client: AsyncClient) -> None:
    response = await test_client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_health_content_type_is_json(test_client: AsyncClient) -> None:
    response = await test_client.get("/api/v1/health")
    assert "application/json" in response.headers["content-type"]


async def test_unknown_route_returns_404(test_client: AsyncClient) -> None:
    response = await test_client.get("/api/v1/nonexistent")
    assert response.status_code == 404


async def test_openapi_schema_accessible(test_client: AsyncClient) -> None:
    response = await test_client.get("/openapi.json")
    assert response.status_code == 200
    schema = response.json()
    assert schema["info"]["title"] == "Groundwork API"
    assert schema["info"]["version"] == "0.1.0"


async def test_openapi_has_health_path(test_client: AsyncClient) -> None:
    response = await test_client.get("/openapi.json")
    schema = response.json()
    assert "/api/v1/health" in schema["paths"]
