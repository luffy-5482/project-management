import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel


class StatusCounts(BaseModel):
    todo: int = 0
    in_progress: int = 0
    in_review: int = 0
    completed: int = 0


class EmployeeDistributionItem(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    job_title: str | None = None
    avatar_url: str | None = None
    is_active: bool
    assigned_tasks: int = 0
    completed_tasks: int = 0


class ProjectProgressItem(BaseModel):
    id: uuid.UUID
    name: str
    total_tasks: int = 0
    completed_tasks: int = 0
    completion_percentage: float = 0.0


class ActivityChartPoint(BaseModel):
    date: str
    count: int


class RecentActivityItem(BaseModel):
    id: int
    actor_id: uuid.UUID
    actor_name: str
    project_id: uuid.UUID | None = None
    project_name: str | None = None
    task_id: uuid.UUID | None = None
    task_title: str | None = None
    action: str
    details: dict[str, Any]
    created_at: datetime


class DashboardSummaryResponse(BaseModel):
    total_projects: int = 0
    total_employees: int = 0
    total_tasks: int = 0
    status_counts: StatusCounts
    employee_distribution: list[EmployeeDistributionItem]
    project_progress: list[ProjectProgressItem]
    activity_chart: list[ActivityChartPoint]
    recent_activity: list[RecentActivityItem]
