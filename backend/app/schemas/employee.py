import uuid
from datetime import datetime
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.base import TaskPriority, TaskStatus, UserRole


import re

_LOCAL_AVATAR_RE = re.compile(
    r"^/api/users/[0-9a-fA-F-]{36}/avatar(\?v=\d+)?$"
)


def _validate_safe_url(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped:
        return None
    if len(stripped) > 2048:
        raise ValueError("Avatar URL must be at most 2048 characters")
    if _LOCAL_AVATAR_RE.match(stripped):
        return stripped
    parsed = urlparse(stripped)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("Avatar URL must be a valid http or https URL")
    return stripped


class EmployeeSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    email: str
    job_title: str | None = None
    avatar_url: str | None = None
    role: UserRole
    is_active: bool


class EmployeePublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    role: UserRole
    name: str
    job_title: str | None = None
    bio: str | None = None
    avatar_url: str | None = None
    is_active: bool
    must_change_password: bool = False
    created_at: datetime
    updated_at: datetime


class EmployeeTaskSummary(BaseModel):
    total_assigned: int = 0
    todo: int = 0
    in_progress: int = 0
    in_review: int = 0
    completed: int = 0


class EmployeeAssignedTask(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_name: str
    title: str
    status: TaskStatus
    priority: TaskPriority
    updated_at: datetime


class EmployeeDetailResponse(EmployeePublic):
    task_summary: EmployeeTaskSummary
    assigned_tasks: list[EmployeeAssignedTask]


class EmployeeListResponse(BaseModel):
    items: list[EmployeePublic]
    total: int


class EmployeeProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(None, min_length=1, max_length=120)
    job_title: str | None = Field(None, max_length=120)
    bio: str | None = Field(None, max_length=2000)
    avatar_url: str | None = Field(None, max_length=2048)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip()
        if not stripped:
            raise ValueError("Name cannot be blank")
        return stripped

    @field_validator("job_title")
    @classmethod
    def strip_job_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip()
        return stripped or None

    @field_validator("avatar_url")
    @classmethod
    def validate_avatar_url(cls, v: str | None) -> str | None:
        return _validate_safe_url(v)


class EmployeeOnboardRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    name: str = Field(..., min_length=1, max_length=120)
    role: UserRole = UserRole.MEMBER
    job_title: str | None = Field(None, max_length=120)
    bio: str | None = Field(None, max_length=2000)
    avatar_url: str | None = Field(None, max_length=2048)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Name cannot be blank")
        return stripped

    @field_validator("job_title")
    @classmethod
    def strip_job_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return v.strip() or None

    @field_validator("avatar_url")
    @classmethod
    def validate_avatar_url(cls, v: str | None) -> str | None:
        return _validate_safe_url(v)


class EmployeeOnboardResponse(BaseModel):
    employee: EmployeePublic
    email_queued: bool
    temporary_password: str | None = Field(
        None,
        description=(
            "Returned only once when SMTP_ENABLED=false so admins can share "
            "initial login credentials during local development."
        ),
    )


class EmployeeStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_active: bool
