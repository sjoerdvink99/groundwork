from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from groundwork.config import settings
from groundwork.deps import bind_llm_session
from groundwork.infrastructure.database import engine
from groundwork.infrastructure.minio import ensure_bucket
from groundwork.infrastructure.qdrant import close_qdrant_client, ensure_collections
from groundwork.infrastructure.redis import close_redis_pool
from groundwork.routes import (
    agent,
    arguments,
    command,
    corpora,
    documents,
    draft,
    gist,
    health,
    hypothesis,
    internal,
    llm_session,
    pipeline,
    search,
    substrate,
    views,
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    await ensure_collections()
    await ensure_bucket()
    yield
    await close_qdrant_client()
    await close_redis_pool()
    await engine.dispose()


def create_app() -> FastAPI:
    app = FastAPI(
        title="Groundwork API",
        version="0.1.0",
        description="Visual analytics for Toulmin argumentation structures",
        lifespan=lifespan,
        dependencies=[Depends(bind_llm_session)],
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.api_cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    prefix = "/api/v1"
    app.include_router(health.router, prefix=prefix)
    app.include_router(corpora.router, prefix=prefix)
    app.include_router(documents.router, prefix=prefix)
    app.include_router(arguments.router, prefix=prefix)
    app.include_router(pipeline.router, prefix=prefix)
    app.include_router(views.router, prefix=prefix)
    app.include_router(agent.router, prefix=prefix)
    app.include_router(hypothesis.router, prefix=prefix)
    app.include_router(substrate.router, prefix=prefix)
    app.include_router(search.router, prefix=prefix)
    app.include_router(command.router, prefix=prefix)
    app.include_router(gist.router, prefix=prefix)
    app.include_router(draft.router, prefix=prefix)
    app.include_router(llm_session.router, prefix=prefix)
    app.include_router(internal.router, prefix=prefix)

    return app


app = create_app()
