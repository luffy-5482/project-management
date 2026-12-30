import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.exceptions import RedisError
from sqlalchemy import text

# Load .env / settings BEFORE importing database.py & cache.py.
from app.core.config import get_settings

settings = get_settings()

from app.core import cache as cache_module  # noqa: E402
from app.core.database import SessionLocal, engine  # noqa: E402
from app.routers import (  # noqa: E402
    attachments,
    auth,
    dashboard,
    issues,
    logs,
    notifications,
    projects,
    tasks,
    users,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    log.info("Starting Project Management API")
    yield
    await cache_module.redis.aclose()
    await engine.dispose()
    log.info("Shut down Project Management API")


app = FastAPI(
    title="Project Management API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth.router)
app.include_router(users.users_router)
app.include_router(users.admin_router)
app.include_router(projects.router)
app.include_router(tasks.router)
app.include_router(dashboard.router)
app.include_router(notifications.router)
app.include_router(attachments.router)
app.include_router(issues.router)
app.include_router(logs.router)


@app.get("/api/health", tags=["health"])
async def health_check() -> JSONResponse:
    db_status = "ok"
    redis_status = "ok"
    http_status = status.HTTP_200_OK

    try:
        async with SessionLocal() as db:
            await db.execute(text("SELECT 1"))
    except Exception:
        log.warning("Healthcheck DB probe failed", exc_info=True)
        db_status = "error"
        http_status = status.HTTP_503_SERVICE_UNAVAILABLE

    try:
        await cache_module.redis.ping()
    except RedisError:
        redis_status = "degraded"

    return JSONResponse(
        status_code=http_status,
        content={
            "status": "ok" if db_status == "ok" else "error",
            "database": db_status,
            "redis": redis_status,
        },
    )
