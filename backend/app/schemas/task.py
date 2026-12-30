import enum
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.base import TaskPriority, TaskStatus
from app.schemas.employee import EmployeeSummary


class TaskSortBy(str, enum.Enum):
    CREATED_AT = "created_at"
    PRIORITY = "priority"
    POSITION = "position"


class SortDir(str, enum.Enum):
    ASC = "asc"
    DESC = "desc"


class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=1, max_length=200)
    description: str | None = Field(None, max_length=10000)
    assignee_id: uuid.UUID | None = None
    status: TaskStatus = TaskStatus.TODO
    priority: TaskPriority = TaskPriority.MEDIUM

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Task title cannot be blank")
        return stripped


class TaskUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(None, min_length=1, max_length=200)
    description: str | None = Field(None, max_length=10000)
    assignee_id: uuid.UUID | None = None
    status: TaskStatus | None = None
    priority: TaskPriority | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip()
        if not stripped:
            raise ValueError("Task title cannot be blank")
        return stripped


class TaskMoveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: TaskStatus
    position: int = Field(..., ge=0)


class TaskResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_name: str
    assignee_id: uuid.UUID | None = None
    assignee: EmployeeSummary | None = None
    created_by: uuid.UUID
    creator: EmployeeSummary
    title: str
    description: str | None = None
    status: TaskStatus
    priority: TaskPriority
    position: int = 0
    created_at: datetime
    updated_at: datetime


class TaskListResponse(BaseModel):
    items: list[TaskResponse]
    total: int
