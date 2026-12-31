import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.cache import cache_get, cache_set, invalidate
from app.models.base import TaskStatus
from app.models.employee import Employee
from app.models.project import Project
from app.models.project_member import ProjectMember
from app.models.task import Task
from app.schemas.notification import ProjectMemberResponse
from app.schemas.project import (
    ProjectCreate,
    ProjectListResponse,
    ProjectResponse,
    ProjectUpdate,
)
from app.services.access_service import (
    accessible_project_ids_subquery,
    add_project_member_if_missing,
    ensure_project_access,
    is_admin,
)
from app.services.activity_service import record_activity
from app.services.notification_service import create_notifications

PROJECTS_LIST_KEY = "projects:list"
DASHBOARD_KEY = "dashboard:summary"

_Creator = aliased(Employee, name="proj_creator")
_Archiver = aliased(Employee, name="proj_archiver")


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
        is_archived=bool(row.is_archived),
        archived_at=row.archived_at,
        archived_by=row.archived_by,
        archived_by_name=row.archived_by_name,
        total_tasks=total_tasks,
        completed_tasks=completed_tasks,
        completion_percentage=_completion_pct(completed_tasks, total_tasks),
        member_count=int(row.member_count or 0),
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _project_aggregate_stmt():
    member_count_sq = (
        select(func.count(ProjectMember.employee_id))
        .where(ProjectMember.project_id == Project.id)
        .correlate(Project)
        .scalar_subquery()
    )
    return (
        select(
            Project.id,
            Project.name,
            Project.description,
            Project.created_by,
            _Creator.name.label("creator_name"),
            Project.is_archived,
            Project.archived_at,
            Project.archived_by,
            _Archiver.name.label("archived_by_name"),
            Project.created_at,
            Project.updated_at,
            func.count(Task.id).label("total_tasks"),
            func.coalesce(
                func.sum(case((Task.status == TaskStatus.COMPLETED, 1), else_=0)), 0
            ).label("completed_tasks"),
            member_count_sq.label("member_count"),
        )
        .join(_Creator, _Creator.id == Project.created_by)
        .outerjoin(_Archiver, _Archiver.id == Project.archived_by)
        .outerjoin(Task, Task.project_id == Project.id)
        .group_by(Project.id, _Creator.name, _Archiver.name)
    )


async def list_projects(
    db: AsyncSession,
    user: Employee,
    *,
    archived: bool = False,
    limit: int = 50,
    offset: int = 0,
    bypass_cache: bool = False,
) -> ProjectListResponse:
    scope = "admin" if is_admin(user) else f"user:{user.id}"
    field = f"{scope}:{int(archived)}:{limit}:{offset}"
    if not bypass_cache:
        cached = await cache_get(PROJECTS_LIST_KEY, field=field)
        if cached is not None:
            return ProjectListResponse.model_validate(cached)

    filters = [Project.is_archived.is_(archived)]
    if not is_admin(user):
        filters.append(Project.id.in_(accessible_project_ids_subquery(user.id)))

    total = int(
        (await db.execute(select(func.count(Project.id)).where(*filters))).scalar_one()
    )
    rows = (
        await db.execute(
            _project_aggregate_stmt()
            .where(*filters)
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


async def get_project(
    db: AsyncSession,
    user: Employee,
    project_id: uuid.UUID,
    *,
    bypass_cache: bool = False,
) -> ProjectResponse:
    # Enforce RBAC view isolation BEFORE checking Redis cache.
    await ensure_project_access(db, user, project_id)

    key = _project_key(project_id)
    if not bypass_cache:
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


def _member_added_message(actor_name: str, project: Project) -> str:
    desc = (project.description or "").strip()
    if desc:
        snippet = desc if len(desc) <= 140 else f"{desc[:137]}..."
        return f"{actor_name} added you to {project.name}. Brief: {snippet}"
    return (
        f"{actor_name} added you to {project.name}. "
        "Open the project to review its details, tasks, and team."
    )


async def create_project(
    db: AsyncSession,
    actor: Employee,
    payload: ProjectCreate,
) -> ProjectResponse:
    project = Project(
        name=payload.name,
        description=payload.description,
        created_by=actor.id,
        is_archived=False,
    )
    db.add(project)
    await db.flush()

    await add_project_member_if_missing(db, project.id, actor.id, actor.id)

    requested_ids = {mid for mid in payload.member_ids if mid != actor.id}
    added_member_ids: list[uuid.UUID] = []
    if requested_ids:
        found_emps = (
            await db.execute(
                select(Employee).where(
                    Employee.id.in_(requested_ids),
                    Employee.is_active.is_(True),
                )
            )
        ).scalars().all()
        found_map = {emp.id: emp for emp in found_emps}
        missing_or_inactive = requested_ids - set(found_map.keys())
        if missing_or_inactive:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="One or more selected employees are invalid or deactivated",
            )
        for emp_id, emp in found_map.items():
            await add_project_member_if_missing(db, project.id, emp_id, actor.id)
            added_member_ids.append(emp_id)
            record_activity(
                db,
                actor_id=actor.id,
                project_id=project.id,
                action="project.member_added",
                details={"employee_id": str(emp_id), "email": emp.email},
            )

    record_activity(
        db,
        actor_id=actor.id,
        project_id=project.id,
        action="project.created",
        details={
            "name": project.name,
            "initial_member_count": len(added_member_ids),
        },
    )

    if added_member_ids:
        create_notifications(
            db,
            recipient_ids=added_member_ids,
            actor_id=actor.id,
            notification_type="project_member_added",
            title=f"Added to project: {project.name}",
            message=_member_added_message(actor.name, project),
            project_id=project.id,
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
    project = (
        await db.execute(select(Project).where(Project.id == project_id))
    ).scalar_one_or_none()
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


async def archive_project(
    db: AsyncSession,
    actor: Employee,
    project_id: uuid.UUID,
) -> ProjectResponse:
    project = (
        await db.execute(select(Project).where(Project.id == project_id))
    ).scalar_one_or_none()
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    if project.is_archived:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Project is already archived",
        )

    project.is_archived = True
    project.archived_at = datetime.now(timezone.utc)
    project.archived_by = actor.id

    record_activity(
        db,
        actor_id=actor.id,
        project_id=project.id,
        action="project.archived",
        details={"name": project.name},
    )
    await db.commit()
    await invalidate(PROJECTS_LIST_KEY, _project_key(project.id), DASHBOARD_KEY)

    row = (
        await db.execute(_project_aggregate_stmt().where(Project.id == project.id))
    ).one()
    return _build_project_response(row)


async def restore_project(
    db: AsyncSession,
    actor: Employee,
    project_id: uuid.UUID,
) -> ProjectResponse:
    project = (
        await db.execute(select(Project).where(Project.id == project_id))
    ).scalar_one_or_none()
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    if not project.is_archived:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Project is not archived",
        )

    project.is_archived = False
    project.archived_at = None
    project.archived_by = None

    record_activity(
        db,
        actor_id=actor.id,
        project_id=project.id,
        action="project.restored",
        details={"name": project.name},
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
    project = (
        await db.execute(select(Project).where(Project.id == project_id))
    ).scalar_one_or_none()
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


async def list_project_members(
    db: AsyncSession,
    user: Employee,
    project_id: uuid.UUID,
) -> list[ProjectMemberResponse]:
    await ensure_project_access(db, user, project_id)
    rows = (
        await db.execute(
            select(ProjectMember, Employee)
            .join(Employee, Employee.id == ProjectMember.employee_id)
            .where(ProjectMember.project_id == project_id)
            .order_by(func.lower(Employee.name), Employee.id)
        )
    ).all()
    return [
        ProjectMemberResponse(
            project_id=pm.project_id,
            employee_id=emp.id,
            name=emp.name,
            email=emp.email,
            job_title=emp.job_title,
            avatar_url=emp.avatar_url,
            role=emp.role.value,
            is_active=emp.is_active,
            added_at=pm.added_at,
        )
        for pm, emp in rows
    ]


async def add_project_member(
    db: AsyncSession,
    actor: Employee,
    project_id: uuid.UUID,
    employee_id: uuid.UUID,
) -> list[ProjectMemberResponse]:
    project = (
        await db.execute(select(Project).where(Project.id == project_id))
    ).scalar_one_or_none()
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    employee = (
        await db.execute(select(Employee).where(Employee.id == employee_id))
    ).scalar_one_or_none()
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Employee not found",
        )
    if not employee.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot add a deactivated employee to a project",
        )

    existing_membership = (
        await db.execute(
            select(ProjectMember).where(
                ProjectMember.project_id == project_id,
                ProjectMember.employee_id == employee_id,
            )
        )
    ).scalar_one_or_none()

    if existing_membership is None:
        await add_project_member_if_missing(db, project_id, employee_id, actor.id)
        record_activity(
            db,
            actor_id=actor.id,
            project_id=project_id,
            action="project.member_added",
            details={"employee_id": str(employee_id), "email": employee.email},
        )
        create_notifications(
            db,
            recipient_ids=[employee_id],
            actor_id=actor.id,
            notification_type="project_member_added",
            title=f"Added to project: {project.name}",
            message=_member_added_message(actor.name, project),
            project_id=project.id,
        )
        await db.commit()
        await invalidate(PROJECTS_LIST_KEY, _project_key(project_id), DASHBOARD_KEY)
    return await list_project_members(db, actor, project_id)


async def remove_project_member(
    db: AsyncSession,
    actor: Employee,
    project_id: uuid.UUID,
    employee_id: uuid.UUID,
) -> None:
    project = (
        await db.execute(select(Project).where(Project.id == project_id))
    ).scalar_one_or_none()
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    membership = (
        await db.execute(
            select(ProjectMember).where(
                ProjectMember.project_id == project_id,
                ProjectMember.employee_id == employee_id,
            )
        )
    ).scalar_one_or_none()
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project member not found",
        )

    await db.delete(membership)
    record_activity(
        db,
        actor_id=actor.id,
        project_id=project_id,
        action="project.member_removed",
        details={"employee_id": str(employee_id)},
    )
    await db.commit()
    await invalidate(PROJECTS_LIST_KEY, _project_key(project_id), DASHBOARD_KEY)
