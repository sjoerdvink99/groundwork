import os
from contextlib import asynccontextmanager

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

_engine = None
_factory = None


def _get_factory() -> async_sessionmaker:
    global _engine, _factory
    if _factory is None:
        db_url = os.getenv(
            "DATABASE_URL",
            "postgresql+asyncpg://groundwork:groundwork@localhost:5433/groundwork",
        )
        _engine = create_async_engine(db_url, poolclass=NullPool)
        _factory = async_sessionmaker(_engine, expire_on_commit=False, class_=AsyncSession)
    return _factory


@asynccontextmanager
async def get_session():
    factory = _get_factory()
    async with factory() as session:
        yield session
