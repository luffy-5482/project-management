import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.activity_log import ActivityLog


def record_activity(
    db: AsyncSession,
    *,
    actor_id: uuid.UUID,
    action: str,
    project_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
    issue_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
) -> ActivityLog:
    """Attach an audit log row to the current transaction. Caller commits."""
    entry = ActivityLog(
        actor_id=actor_id,
        project_id=project_id,
        task_id=task_id,
        issue_id=issue_id,
        action=action,
        details=details or {},
    )
    db.add(entry)
    return entry
