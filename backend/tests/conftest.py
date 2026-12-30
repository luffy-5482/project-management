import os
import uuid
from collections.abc import AsyncIterator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

# Ensure safe defaults exist for test runs before importing app modules.
os.environ.setdefault("JWT_SECRET", "test-only-jwt-secret-key-at-least-32-chars")
os.environ.setdefault("SMTP_ENABLED", "false")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:3000")

from app.core import cache as cache_module  # noqa: E402
from app.core.database import SessionLocal, engine  # noqa: E402
from app.core.security import create_access_token, hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models.base import UserRole  # noqa: E402
from app.models.employee import Employee  # noqa: E402


@pytest_asyncio.fixture(autouse=True)
async def clean_state() -> AsyncIterator[None]:
    """Reset PostgreSQL tables and Redis keys between tests.

    Tables are created solely by Alembic running schema.sql before pytest starts.
    """
    async with SessionLocal() as session:
        await session.execute(
            text(
                "TRUNCATE TABLE notifications, attachments, issue_comments, issues, "
                "activity_logs, tasks, project_members, projects, employees "
                "RESTART IDENTITY CASCADE"
            )
        )
        await session.commit()

    try:
        await cache_module.redis.flushdb()
    except Exception:
        pass

    yield

    try:
        await cache_module.redis.flushdb()
    except Exception:
        pass


@pytest_asyncio.fixture(scope="session", autouse=True)
async def dispose_engine_after_suite():
    yield
    await cache_module.redis.aclose()
    await engine.dispose()


@pytest_asyncio.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac


async def create_employee(
    db: AsyncSession,
    *,
    email: str,
    password: str = "StrongPass!123",
    role: UserRole = UserRole.MEMBER,
    name: str = "Test User",
    job_title: str = "Engineer",
    is_active: bool = True,
) -> tuple[Employee, str, dict[str, str]]:
    hashed = await hash_password(password)
    emp = Employee(
        id=uuid.uuid4(),
        email=email.lower(),
        hashed_password=hashed,
        role=role,
        name=name,
        job_title=job_title,
        is_active=is_active,
    )
    db.add(emp)
    await db.commit()
    await db.refresh(emp)
    token, _ = create_access_token(emp.id, emp.role.value)
    headers = {"Authorization": f"Bearer {token}"}
    return emp, password, headers


@pytest_asyncio.fixture
async def admin_user(db_session: AsyncSession):
    return await create_employee(
        db_session,
        email="admin@example.com",
        role=UserRole.ADMIN,
        name="Alice Admin",
        job_title="Engineering Lead",
    )


@pytest_asyncio.fixture
async def member_user(db_session: AsyncSession):
    return await create_employee(
        db_session,
        email="member@example.com",
        role=UserRole.MEMBER,
        name="Bob Member",
        job_title="Software Engineer",
    )


@pytest_asyncio.fixture
async def second_member_user(db_session: AsyncSession):
    return await create_employee(
        db_session,
        email="charlie@example.com",
        role=UserRole.MEMBER,
        name="Charlie Member",
        job_title="Designer",
    )
