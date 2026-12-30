import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import String, cast, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import invalidate
from app.models.activity_log import ActivityLog
from app.models.employee import Employee
from app.models.issue import Issue
from app.models.project import Project
from app.models.task import Task
from app.schemas.activity_log import (
    ActivityLogItem,
    ActivityLogListResponse,
    LogCleanupResponse,
)
from app.services.access_service import (
    accessible_project_ids_subquery,
    ensure_project_access,
    is_admin,
)
from app.services.activity_service import record_activity


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def list_activity_logs(
    db: AsyncSession,
    user: Employee,
    *,
    project_id: uuid.UUID | None = None,
    actor_id: uuid.UUID | None = None,
    action: str | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> ActivityLogListResponse:
    """Return audit logs strictly isolated by role and project membership.

    - Admin: sees all organization activity logs.
    - Member: sees logs for projects they belong to, plus their own actions.
    """
    filters = []

    if project_id is not None:
        await ensure_project_access(db, user, project_id)
        filters.append(ActivityLog.project_id == project_id)
    elif not is_admin(user):
        filters.append(
            or_(
                ActivityLog.project_id.in_(accessible_project_ids_subquery(user.id)),
                ActivityLog.actor_id == user.id,
            )
        )

    if actor_id is not None:
        filters.append(ActivityLog.actor_id == actor_id)

    if action is not None and action.strip():
        cleaned = _escape_like(action.strip())
        if "." in cleaned:
            filters.append(ActivityLog.action == action.strip())
        else:
            filters.append(ActivityLog.action.ilike(f"{cleaned}.%", escape="\\"))

    if q is not None and q.strip():
        pattern = f"%{_escape_like(q.strip())}%"
        filters.append(
            or_(
                ActivityLog.action.ilike(pattern, escape="\\"),
                Employee.name.ilike(pattern, escape="\\"),
                Project.name.ilike(pattern, escape="\\"),
                Task.title.ilike(pattern, escape="\\"),
                Issue.title.ilike(pattern, escape="\\"),
                cast(ActivityLog.details, String).ilike(pattern, escape="\\"),
            )
        )

    base_from = (
        select(
            ActivityLog,
            Employee.name.label("actor_name"),
            Employee.email.label("actor_email"),
            Project.name.label("project_name"),
            Task.title.label("task_title"),
            Issue.title.label("issue_title"),
        )
        .join(Employee, Employee.id == ActivityLog.actor_id)
        .outerjoin(Project, Project.id == ActivityLog.project_id)
        .outerjoin(Task, Task.id == ActivityLog.task_id)
        .outerjoin(Issue, Issue.id == ActivityLog.issue_id)
        .where(*filters)
    )

    count_stmt = (
        select(func.count(ActivityLog.id))
        .select_from(ActivityLog)
        .join(Employee, Employee.id == ActivityLog.actor_id)
        .outerjoin(Project, Project.id == ActivityLog.project_id)
        .outerjoin(Task, Task.id == ActivityLog.task_id)
        .outerjoin(Issue, Issue.id == ActivityLog.issue_id)
        .where(*filters)
    )

    total = int((await db.execute(count_stmt)).scalar_one())
    rows = (
        await db.execute(
            base_from.order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()

    return ActivityLogListResponse(
        items=[
            ActivityLogItem(
                id=log.id,
                actor_id=log.actor_id,
                actor_name=actor_name,
                actor_email=actor_email,
                project_id=log.project_id,
                project_name=project_name,
                task_id=log.task_id,
                task_title=task_title,
                issue_id=log.issue_id,
                issue_title=issue_title,
                action=log.action,
                details=log.details or {},
                created_at=log.created_at,
            )
            for log, actor_name, actor_email, project_name, task_title, issue_title in rows
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


async def cleanup_old_logs(
    db: AsyncSession,
    actor: Employee,
    older_than_days: int,
) -> LogCleanupResponse:
    """Delete audit log rows older than the configured retention window."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=older_than_days)
    result = await db.execute(
        delete(ActivityLog).where(ActivityLog.created_at < cutoff)
    )
    deleted_count = int(result.rowcount or 0)
    record_activity(
        db,
        actor_id=actor.id,
        action="logs.cleaned_up",
        details={"older_than_days": older_than_days, "deleted_count": deleted_count},
    )
    await db.commit()
    await invalidate("dashboard:summary")
    return LogCleanupResponse(
        deleted_count=deleted_count,
        older_than_days=older_than_days,
    )
