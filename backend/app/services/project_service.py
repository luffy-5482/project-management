import uuid

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache_get, cache_set, invalidate
from app.models.base import TaskStatus
from app.models.employee import Employee
from app.models.project import Project
from app.models.task import Task
from app.schemas.project import (
    ProjectCreate,
    ProjectListResponse,
    ProjectResponse,
    ProjectUpdate,
)
from app.services.activity_service import record_activity

PROJECTS_LIST_KEY = "projects:list"
DASHBOARD_KEY = "dashboard:summary"


def _project_key(project_id: uuid.UUID) -> str:
    return f"project:{project_id}"


def _completion_pct(completed: int, total: int) -> float:
    if total <= 0:
        return 0.0
    return round((completed / total) * 100.0, 1)


def _build_project_response(row) -> ProjectResponse:
    total_tasks = int(row.total_tasks or 0)
    completed_tasks = int(row.completed_tasks or 0)
    return ProjectResponse(
        id=row.id,
        name=row.name,
        description=row.description,
        created_by=row.created_by,
        creator_name=row.creator_name,
        total_tasks=total_tasks,
        completed_tasks=completed_tasks,
        completion_percentage=_completion_pct(completed_tasks, total_tasks),
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _project_aggregate_stmt():
    return (
        select(
            Project.id,
            Project.name,
            Project.description,
            Project.created_by,
            Employee.name.label("creator_name"),
            Project.created_at,
            Project.updated_at,
            func.count(Task.id).label("total_tasks"),
            func.coalesce(
                func.sum(case((Task.status == TaskStatus.COMPLETED, 1), else_=0)), 0
            ).label("completed_tasks"),
        )
        .join(Employee, Employee.id == Project.created_by)
        .outerjoin(Task, Task.project_id == Project.id)
        .group_by(Project.id, Employee.name)
    )


async def list_projects(
    db: AsyncSession, *, limit: int = 50, offset: int = 0
) -> ProjectListResponse:
    field = f"{limit}:{offset}"
    cached = await cache_get(PROJECTS_LIST_KEY, field=field)
    if cached is not None:
        return ProjectListResponse.model_validate(cached)

    total = int((await db.execute(select(func.count(Project.id)))).scalar_one())
    rows = (
        await db.execute(
            _project_aggregate_stmt()
            .order_by(Project.created_at.desc(), Project.id)
            .limit(limit)
            .offset(offset)
        )
    ).all()

    response = ProjectListResponse(
        items=[_build_project_response(row) for row in rows],
        total=total,
    )
    await cache_set(PROJECTS_LIST_KEY, response.model_dump(mode="json"), field=field)
    return response


async def get_project(db: AsyncSession, project_id: uuid.UUID) -> ProjectResponse:
    key = _project_key(project_id)
    cached = await cache_get(key)
    if cached is not None:
        return ProjectResponse.model_validate(cached)

    row = (
        await db.execute(_project_aggregate_stmt().where(Project.id == project_id))
    ).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    response = _build_project_response(row)
    await cache_set(key, response.model_dump(mode="json"))
    return response


async def create_project(
    db: AsyncSession,
    actor: Employee,
    payload: ProjectCreate,
) -> ProjectResponse:
    project = Project(
        name=payload.name,
        description=payload.description,
        created_by=actor.id,
    )
    db.add(project)
    await db.flush()

    record_activity(
        db,
        actor_id=actor.id,
        project_id=project.id,
        action="project.created",
        details={"name": project.name},
    )
    await db.commit()
    await invalidate(PROJECTS_LIST_KEY, _project_key(project.id), DASHBOARD_KEY)

    row = (
        await db.execute(_project_aggregate_stmt().where(Project.id == project.id))
    ).one()
    return _build_project_response(row)


async def update_project(
    db: AsyncSession,
    actor: Employee,
    project_id: uuid.UUID,
    payload: ProjectUpdate,
) -> ProjectResponse:
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalar_one_or_none()
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    updates = payload.model_dump(exclude_unset=True)
    changes: dict[str, dict[str, str | None]] = {}
    for field, new_value in updates.items():
        old_value = getattr(project, field)
        if old_value != new_value:
            changes[field] = {"from": old_value, "to": new_value}
            setattr(project, field, new_value)

    if changes:
        record_activity(
            db,
            actor_id=actor.id,
            project_id=project.id,
            action="project.updated",
            details={"changes": changes},
        )
        await db.commit()
        await invalidate(PROJECTS_LIST_KEY, _project_key(project.id), DASHBOARD_KEY)

    row = (
        await db.execute(_project_aggregate_stmt().where(Project.id == project.id))
    ).one()
    return _build_project_response(row)


async def delete_project(
    db: AsyncSession,
    actor: Employee,
    project_id: uuid.UUID,
) -> None:
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalar_one_or_none()
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    record_activity(
        db,
        actor_id=actor.id,
        project_id=None,
        task_id=None,
        action="project.deleted",
        details={"project_id": str(project.id), "name": project.name},
    )
    await db.delete(project)
    await db.commit()
    await invalidate(PROJECTS_LIST_KEY, _project_key(project_id), DASHBOARD_KEY)
