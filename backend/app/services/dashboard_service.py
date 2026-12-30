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
from app.services.access_service import accessible_project_ids_subquery, is_admin

DASHBOARD_CACHE_KEY = "dashboard:summary"
ACTIVITY_DAYS = 14


def _completion_pct(completed: int, total: int) -> float:
    if total <= 0:
        return 0.0
    return round((completed / total) * 100.0, 1)


async def get_dashboard_summary(
    db: AsyncSession,
    user: Employee,
    *,
    bypass_cache: bool = False,
) -> DashboardSummaryResponse:
    # Admin keeps field "_" so one global dashboard cache key serves admins;
    # members get strictly scoped per-user cache fields under the same hash.
    cache_field = "_" if is_admin(user) else f"user:{user.id}"
    if not bypass_cache:
        cached = await cache_get(DASHBOARD_CACHE_KEY, field=cache_field)
        if cached is not None:
            return DashboardSummaryResponse.model_validate(cached)

    admin_view = is_admin(user)
    allowed_projects = None if admin_view else accessible_project_ids_subquery(user.id)

    proj_filter = []
    task_filter = []
    activity_filter = []
    if allowed_projects is not None:
        proj_filter.append(Project.id.in_(allowed_projects))
        task_filter.append(Task.project_id.in_(allowed_projects))
        activity_filter.append(ActivityLog.project_id.in_(allowed_projects))

    total_projects = int(
        (
            await db.execute(select(func.count(Project.id)).where(*proj_filter))
        ).scalar_one()
    )
    total_employees = int(
        (
            await db.execute(
                select(func.count(Employee.id)).where(Employee.is_active.is_(True))
            )
        ).scalar_one()
    )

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
            ).where(*task_filter)
        )
    ).one()

    # Employee distribution scoped to accessible tasks for members
    if allowed_projects is not None:
        task_join_cond = (Task.assignee_id == Employee.id) & (
            Task.project_id.in_(allowed_projects)
        )
    else:
        task_join_cond = Task.assignee_id == Employee.id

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
            .outerjoin(Task, task_join_cond)
            .where(Employee.is_active.is_(True))
            .group_by(Employee.id)
            .order_by(func.count(Task.id).desc(), func.lower(Employee.name))
        )
    ).all()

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
            .where(Project.is_archived.is_(False), *proj_filter)
            .group_by(Project.id)
            .order_by(Project.created_at.desc(), Project.id)
        )
    ).all()

    today_utc = datetime.now(timezone.utc).date()
    start_date = today_utc - timedelta(days=ACTIVITY_DAYS - 1)
    start_dt = datetime.combine(start_date, datetime.min.time(), tzinfo=timezone.utc)
    day_bucket = func.date_trunc("day", ActivityLog.created_at).label("day")

    chart_rows = (
        await db.execute(
            select(day_bucket, func.count(ActivityLog.id).label("count"))
            .where(ActivityLog.created_at >= start_dt, *activity_filter)
            .group_by(day_bucket)
            .order_by(day_bucket.asc())
        )
    ).all()

    counts_by_day: dict[str, int] = {}
    for row in chart_rows:
        counts_by_day[row.day.date().isoformat()] = int(row.count)

    activity_chart = [
        ActivityChartPoint(
            date=(start_date + timedelta(days=offset)).isoformat(),
            count=counts_by_day.get(
                (start_date + timedelta(days=offset)).isoformat(), 0
            ),
        )
        for offset in range(ACTIVITY_DAYS)
    ]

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
            .where(*activity_filter)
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
    await cache_set(DASHBOARD_CACHE_KEY, summary.model_dump(mode="json"), field=cache_field)
    return summary
