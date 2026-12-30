import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user, require_role
from app.models.base import UserRole
from app.models.employee import Employee
from app.schemas.activity_log import ActivityLogListResponse, LogCleanupResponse
from app.services import log_service

router = APIRouter(prefix="/api/logs", tags=["logs"])


@router.get("", response_model=ActivityLogListResponse)
async def list_logs(
    project_id: uuid.UUID | None = Query(None),
    actor_id: uuid.UUID | None = Query(None),
    action: str | None = Query(None, max_length=50),
    q: str | None = Query(None, max_length=200),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ActivityLogListResponse:
    return await log_service.list_activity_logs(
        db,
        current_user,
        project_id=project_id,
        actor_id=actor_id,
        action=action,
        q=q,
        limit=limit,
        offset=offset,
    )


@router.post("/cleanup", response_model=LogCleanupResponse)
async def cleanup_logs(
    older_than_days: int | None = Query(None, ge=1, le=3650),
    admin_user: Employee = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> LogCleanupResponse:
    days = (
        older_than_days
        if older_than_days is not None
        else get_settings().log_retention_days
    )
    return await log_service.cleanup_old_logs(db, admin_user, days)
