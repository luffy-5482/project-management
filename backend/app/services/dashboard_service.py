from datetime import datetime, timedelta, timezone

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache_get, cache_set
from app.models.activity_log import ActivityLog
from app.models.base import TaskStatus
from app.models.employee import Employee
from app.models.project import Project
from app.models.task import Task
from app.schemas.dashboard import (
    ActivityChartPoint,
    DashboardSummaryResponse,
    EmployeeDistributionItem,
    ProjectProgressItem,
    RecentActivityItem,
    StatusCounts,
)

DASHBOARD_CACHE_KEY = "dashboard:summary"
ACTIVITY_DAYS = 14


def _completion_pct(completed: int, total: int) -> float:
    if total <= 0:
        return 0.0
    return round((completed / total) * 100.0, 1)


async def get_dashboard_summary(db: AsyncSession) -> DashboardSummaryResponse:
    cached = await cache_get(DASHBOARD_CACHE_KEY)
    if cached is not None:
        return DashboardSummaryResponse.model_validate(cached)

    # Scalar totals
    total_projects = int((await db.execute(select(func.count(Project.id)))).scalar_one())
    total_employees = int(
        (
            await db.execute(
                select(func.count(Employee.id)).where(Employee.is_active.is_(True))
            )
        ).scalar_one()
    )

    # Status breakdown + total tasks in one query
    status_row = (
        await db.execute(
            select(
                func.count(Task.id).label("total"),
                func.coalesce(
                    func.sum(case((Task.status == TaskStatus.TODO, 1), else_=0)), 0
                ).label("todo"),
                func.coalesce(
                    func.sum(case((Task.status == TaskStatus.IN_PROGRESS, 1), else_=0)), 0
                ).label("in_progress"),
                func.coalesce(
                    func.sum(case((Task.status == TaskStatus.IN_REVIEW, 1), else_=0)), 0
                ).label("in_review"),
                func.coalesce(
                    func.sum(case((Task.status == TaskStatus.COMPLETED, 1), else_=0)), 0
                ).label("completed"),
            )
        )
    ).one()

    # Employee distribution (single aggregate query, zero N+1)
    emp_rows = (
        await db.execute(
            select(
                Employee.id,
                Employee.name,
                Employee.email,
                Employee.job_title,
                Employee.avatar_url,
                Employee.is_active,
                func.count(Task.id).label("assigned_tasks"),
                func.coalesce(
                    func.sum(case((Task.status == TaskStatus.COMPLETED, 1), else_=0)), 0
                ).label("completed_tasks"),
            )
            .outerjoin(Task, Task.assignee_id == Employee.id)
            .where(Employee.is_active.is_(True))
            .group_by(Employee.id)
            .order_by(func.count(Task.id).desc(), func.lower(Employee.name))
        )
    ).all()

    # Project progress (single aggregate query, zero N+1)
    proj_rows = (
        await db.execute(
            select(
                Project.id,
                Project.name,
                func.count(Task.id).label("total_tasks"),
                func.coalesce(
                    func.sum(case((Task.status == TaskStatus.COMPLETED, 1), else_=0)), 0
                ).label("completed_tasks"),
            )
            .outerjoin(Task, Task.project_id == Project.id)
            .group_by(Project.id)
            .order_by(Project.created_at.desc(), Project.id)
        )
    ).all()

    # Daily activity chart over the last 14 UTC days via DATE_TRUNC('day', created_at)
    today_utc = datetime.now(timezone.utc).date()
    start_date = today_utc - timedelta(days=ACTIVITY_DAYS - 1)
    start_dt = datetime.combine(start_date, datetime.min.time(), tzinfo=timezone.utc)
    day_bucket = func.date_trunc("day", ActivityLog.created_at).label("day")

    chart_rows = (
        await db.execute(
            select(day_bucket, func.count(ActivityLog.id).label("count"))
            .where(ActivityLog.created_at >= start_dt)
            .group_by(day_bucket)
            .order_by(day_bucket.asc())
        )
    ).all()

    counts_by_day: dict[str, int] = {}
    for row in chart_rows:
        day_str = row.day.date().isoformat()
        counts_by_day[day_str] = int(row.count)

    activity_chart = [
        ActivityChartPoint(
            date=(start_date + timedelta(days=offset)).isoformat(),
            count=counts_by_day.get(
                (start_date + timedelta(days=offset)).isoformat(), 0
            ),
        )
        for offset in range(ACTIVITY_DAYS)
    ]

    # Recent activity feed (single joined query, zero N+1)
    recent_rows = (
        await db.execute(
            select(
                ActivityLog.id,
                ActivityLog.actor_id,
                Employee.name.label("actor_name"),
                ActivityLog.project_id,
                Project.name.label("project_name"),
                ActivityLog.task_id,
                Task.title.label("task_title"),
                ActivityLog.action,
                ActivityLog.details,
                ActivityLog.created_at,
            )
            .join(Employee, Employee.id == ActivityLog.actor_id)
            .outerjoin(Project, Project.id == ActivityLog.project_id)
            .outerjoin(Task, Task.id == ActivityLog.task_id)
            .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
            .limit(10)
        )
    ).all()

    summary = DashboardSummaryResponse(
        total_projects=total_projects,
        total_employees=total_employees,
        total_tasks=int(status_row.total),
        status_counts=StatusCounts(
            todo=int(status_row.todo),
            in_progress=int(status_row.in_progress),
            in_review=int(status_row.in_review),
            completed=int(status_row.completed),
        ),
        employee_distribution=[
            EmployeeDistributionItem(
                id=row.id,
                name=row.name,
                email=row.email,
                job_title=row.job_title,
                avatar_url=row.avatar_url,
                is_active=row.is_active,
                assigned_tasks=int(row.assigned_tasks),
                completed_tasks=int(row.completed_tasks),
            )
            for row in emp_rows
        ],
        project_progress=[
            ProjectProgressItem(
                id=row.id,
                name=row.name,
                total_tasks=int(row.total_tasks),
                completed_tasks=int(row.completed_tasks),
                completion_percentage=_completion_pct(
                    int(row.completed_tasks), int(row.total_tasks)
                ),
            )
            for row in proj_rows
        ],
        activity_chart=activity_chart,
        recent_activity=[
            RecentActivityItem(
                id=row.id,
                actor_id=row.actor_id,
                actor_name=row.actor_name,
                project_id=row.project_id,
                project_name=row.project_name,
                task_id=row.task_id,
                task_title=row.task_title,
                action=row.action,
                details=row.details or {},
                created_at=row.created_at,
            )
            for row in recent_rows
        ],
    )
    await cache_set(DASHBOARD_CACHE_KEY, summary.model_dump(mode="json"))
    return summary
