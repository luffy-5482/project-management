import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class ProjectMemberResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    project_id: uuid.UUID
    employee_id: uuid.UUID
    name: str
    email: str
    job_title: str | None = None
    avatar_url: str | None = None
    role: str
    is_active: bool
    added_at: datetime


class ProjectMemberAdd(BaseModel):
    model_config = ConfigDict(extra="forbid")

    employee_id: uuid.UUID


class NotificationResponse(BaseModel):
    id: uuid.UUID
    recipient_id: uuid.UUID
    actor_id: uuid.UUID | None = None
    actor_name: str | None = None
    project_id: uuid.UUID | None = None
    project_name: str | None = None
    task_id: uuid.UUID | None = None
    issue_id: uuid.UUID | None = None
    type: str
    title: str
    message: str
    is_read: bool
    read_at: datetime | None = None
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: list[NotificationResponse]
    total: int
    unread_count: int


class UnreadCountResponse(BaseModel):
    unread_count: int
