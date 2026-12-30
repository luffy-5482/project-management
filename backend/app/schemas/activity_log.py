import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel


class ActivityLogItem(BaseModel):
    id: int
    actor_id: uuid.UUID
    actor_name: str
    actor_email: str
    project_id: uuid.UUID | None = None
    project_name: str | None = None
    task_id: uuid.UUID | None = None
    task_title: str | None = None
    issue_id: uuid.UUID | None = None
    issue_title: str | None = None
    action: str
    details: dict[str, Any]
    created_at: datetime


class ActivityLogListResponse(BaseModel):
    items: list[ActivityLogItem]
    total: int
    limit: int
    offset: int


class LogCleanupResponse(BaseModel):
    deleted_count: int
    older_than_days: int
