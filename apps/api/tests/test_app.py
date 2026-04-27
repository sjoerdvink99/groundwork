from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from groundwork.main import create_app


def test_create_app_returns_fastapi() -> None:
    app = create_app()
    assert isinstance(app, FastAPI)


def test_cors_middleware_present() -> None:
    app = create_app()
    middleware_classes = [m.cls for m in app.user_middleware]
    assert CORSMiddleware in middleware_classes


def test_routes_registered() -> None:
    app = create_app()
    paths = {getattr(route, "path", "") for route in app.routes}
    assert "/api/v1/health" in paths
    assert len(app.routes) >= 13
