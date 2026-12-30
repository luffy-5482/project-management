import enum
import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.base import IssueSeverity, IssueStatus
from app.schemas.employee import EmployeeSummary


class IssueSortBy(str, enum.Enum):
    CREATED_AT = "created_at"
    SEVERITY = "severity"


class IssueCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=1, max_length=200)
    description: str | None = Field(None, max_length=10000)
    task_id: uuid.UUID | None = None
    assignee_id: uuid.UUID | None = None
    severity: IssueSeverity = IssueSeverity.MEDIUM

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Issue title cannot be blank")
        return stripped


class IssueUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(None, min_length=1, max_length=200)
    description: str | None = Field(None, max_length=10000)
    task_id: uuid.UUID | None = None
    assignee_id: uuid.UUID | None = None
    severity: IssueSeverity | None = None
    status: IssueStatus | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip()
        if not stripped:
            raise ValueError("Issue title cannot be blank")
        return stripped


class IssueResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_name: str
    task_id: uuid.UUID | None = None
    task_title: str | None = None
    reporter_id: uuid.UUID
    reporter: EmployeeSummary
    assignee_id: uuid.UUID | None = None
    assignee: EmployeeSummary | None = None
    title: str
    description: str | None = None
    severity: IssueSeverity
    status: IssueStatus
    comment_count: int = 0
    created_at: datetime
    updated_at: datetime


class IssueListResponse(BaseModel):
    items: list[IssueResponse]
    total: int


class IssueCommentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: str = Field(..., min_length=1, max_length=5000)

    @field_validator("body")
    @classmethod
    def strip_body(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Comment cannot be blank")
        return stripped


class IssueCommentResponse(BaseModel):
    id: uuid.UUID
    issue_id: uuid.UUID
    author: EmployeeSummary
    body: str
    created_at: datetime
    updated_at: datetime


class IssueActivityResponse(BaseModel):
    id: int
    actor_id: uuid.UUID
    actor_name: str
    action: str
    details: dict[str, Any]
    created_at: datetime
