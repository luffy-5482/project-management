import os
from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

engine = create_async_engine(
    os.environ["DATABASE_URL"],  # postgresql+asyncpg://user:pass@host:5432/db
    pool_size=int(os.getenv("DB_POOL_SIZE", "10")),
    max_overflow=int(os.getenv("DB_MAX_OVERFLOW", "10")),
    pool_timeout=5,
    pool_pre_ping=True,
    pool_recycle=1800,
    connect_args={
        "timeout": 5,
        "server_settings": {
            "statement_timeout": "5000",  # ms
            "lock_timeout": "3000",
            "idle_in_transaction_session_timeout": "10000",
        },
    },
)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_db() -> AsyncIterator[AsyncSession]:
    """Services call commit(). Closing the session rolls back anything left open."""
    async with SessionLocal() as session:
        yield session
