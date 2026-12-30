import time
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import invalidate
from app.core.config import get_settings
from app.core.security import generate_temporary_password, hash_password
from app.models.base import TaskStatus
from app.models.employee import Employee
from app.models.project import Project
from app.models.task import Task
from app.schemas.employee import (
    EmployeeAssignedTask,
    EmployeeDetailResponse,
    EmployeeListResponse,
    EmployeeOnboardRequest,
    EmployeeOnboardResponse,
    EmployeeProfileUpdate,
    EmployeePublic,
    EmployeeStatusUpdate,
    EmployeeTaskSummary,
)
from app.services.access_service import accessible_project_ids_subquery, is_admin
from app.services.activity_service import record_activity

DASHBOARD_CACHE_KEY = "dashboard:summary"
AVATAR_MAX_BYTES = 5 * 1024 * 1024  # 5 MB

_AVATAR_MIME_TO_EXT = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
}


def _detect_image_type(header: bytes) -> tuple[str, str]:
    """Validate avatar image strictly from magic bytes."""
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if header.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if header.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif", ".gif"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "image/webp", ".webp"
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Only PNG, JPEG, GIF, and WebP images are allowed for profile photos",
    )


def _avatar_dir() -> Path:
    root = Path(get_settings().upload_dir).resolve()
    target = (root / "avatars").resolve()
    target.mkdir(parents=True, exist_ok=True)
    return target


def _remove_existing_avatar_files(employee_id: uuid.UUID) -> None:
    folder = _avatar_dir()
    for ext in _AVATAR_MIME_TO_EXT.values():
        candidate = (folder / f"{employee_id}{ext}").resolve()
        if candidate.is_relative_to(folder) and candidate.is_file():
            candidate.unlink(missing_ok=True)


async def upload_own_avatar(
    db: AsyncSession,
    actor: Employee,
    file: UploadFile,
) -> EmployeePublic:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(64 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > AVATAR_MAX_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Profile photo exceeds the 5 MB limit",
            )
        chunks.append(chunk)

    if total == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty",
        )

    content = b"".join(chunks)
    _mime_type, ext = _detect_image_type(content[:16])

    folder = _avatar_dir()
    _remove_existing_avatar_files(actor.id)
    target = (folder / f"{actor.id}{ext}").resolve()
    if not target.is_relative_to(folder):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid avatar path",
        )
    target.write_bytes(content)

    actor.avatar_url = f"/api/users/{actor.id}/avatar?v={int(time.time() * 1000)}"
    record_activity(
        db,
        actor_id=actor.id,
        action="employee.profile_updated",
        details={"employee_id": str(actor.id), "fields": ["avatar_url"]},
    )
    await db.commit()
    await db.refresh(actor)
    await invalidate(DASHBOARD_CACHE_KEY)
    return EmployeePublic.model_validate(actor)


async def delete_own_avatar(
    db: AsyncSession,
    actor: Employee,
) -> EmployeePublic:
    _remove_existing_avatar_files(actor.id)
    actor.avatar_url = None
    record_activity(
        db,
        actor_id=actor.id,
        action="employee.profile_updated",
        details={"employee_id": str(actor.id), "fields": ["avatar_url"]},
    )
    await db.commit()
    await db.refresh(actor)
    await invalidate(DASHBOARD_CACHE_KEY)
    return EmployeePublic.model_validate(actor)


def get_employee_avatar_file(employee_id: uuid.UUID) -> tuple[Path, str]:
    folder = _avatar_dir()
    for mime_type, ext in _AVATAR_MIME_TO_EXT.items():
        candidate = (folder / f"{employee_id}{ext}").resolve()
        if candidate.is_relative_to(folder) and candidate.is_file():
            return candidate, mime_type
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Avatar not found",
    )


async def list_employees(
    db: AsyncSession,
    *,
    include_inactive: bool = True,
    limit: int = 100,
    offset: int = 0,
) -> EmployeeListResponse:
    base_query = select(Employee)
    count_query = select(func.count(Employee.id))
    if not include_inactive:
        base_query = base_query.where(Employee.is_active.is_(True))
        count_query = count_query.where(Employee.is_active.is_(True))

    total = (await db.execute(count_query)).scalar_one()
    result = await db.execute(
        base_query.order_by(Employee.is_active.desc(), func.lower(Employee.name), Employee.id)
        .limit(limit)
        .offset(offset)
    )
    employees = result.scalars().all()
    return EmployeeListResponse(
        items=[EmployeePublic.model_validate(emp) for emp in employees],
        total=int(total),
    )


async def get_employee_detail(
    db: AsyncSession,
    viewer: Employee,
    employee_id: uuid.UUID,
) -> EmployeeDetailResponse:
    emp_result = await db.execute(select(Employee).where(Employee.id == employee_id))
    employee = emp_result.scalar_one_or_none()
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Employee not found",
        )

    # RBAC view isolation: members only see tasks inside shared projects.
    task_filters = [Task.assignee_id == employee_id]
    if not is_admin(viewer):
        task_filters.append(Task.project_id.in_(accessible_project_ids_subquery(viewer.id)))

    summary_stmt = select(
        func.count(Task.id).label("total_assigned"),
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
    ).where(*task_filters)
    summary_row = (await db.execute(summary_stmt)).one()

    tasks_stmt = (
        select(
            Task.id,
            Task.project_id,
            Project.name.label("project_name"),
            Task.title,
            Task.status,
            Task.priority,
            Task.updated_at,
        )
        .join(Project, Project.id == Task.project_id)
        .where(*task_filters)
        .order_by(Task.updated_at.desc(), Task.id)
        .limit(25)
    )
    task_rows = (await db.execute(tasks_stmt)).all()

    return EmployeeDetailResponse(
        **EmployeePublic.model_validate(employee).model_dump(),
        task_summary=EmployeeTaskSummary(
            total_assigned=int(summary_row.total_assigned),
            todo=int(summary_row.todo),
            in_progress=int(summary_row.in_progress),
            in_review=int(summary_row.in_review),
            completed=int(summary_row.completed),
        ),
        assigned_tasks=[
            EmployeeAssignedTask(
                id=row.id,
                project_id=row.project_id,
                project_name=row.project_name,
                title=row.title,
                status=row.status,
                priority=row.priority,
                updated_at=row.updated_at,
            )
            for row in task_rows
        ],
    )


async def update_own_profile(
    db: AsyncSession,
    current_user: Employee,
    payload: EmployeeProfileUpdate,
) -> EmployeePublic:
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return EmployeePublic.model_validate(current_user)

    for field, value in updates.items():
        setattr(current_user, field, value)

    record_activity(
        db,
        actor_id=current_user.id,
        action="employee.profile_updated",
        details={"fields": sorted(updates.keys())},
    )
    await db.commit()
    await db.refresh(current_user)
    await invalidate(DASHBOARD_CACHE_KEY)
    return EmployeePublic.model_validate(current_user)


async def onboard_employee(
    db: AsyncSession,
    actor: Employee,
    payload: EmployeeOnboardRequest,
) -> tuple[EmployeeOnboardResponse, str]:
    normalized_email = payload.email.strip().lower()
    existing = await db.execute(
        select(Employee.id).where(func.lower(Employee.email) == normalized_email)
    )
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An employee with this email already exists",
        )

    temp_password = generate_temporary_password()
    hashed = await hash_password(temp_password)

    employee = Employee(
        email=normalized_email,
        hashed_password=hashed,
        role=payload.role,
        name=payload.name,
        job_title=payload.job_title,
        bio=payload.bio,
        avatar_url=payload.avatar_url,
        is_active=True,
        must_change_password=True,
    )
    db.add(employee)
    await db.flush()

    record_activity(
        db,
        actor_id=actor.id,
        action="employee.onboarded",
        details={
            "employee_id": str(employee.id),
            "email": employee.email,
            "role": employee.role.value,
        },
    )

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An employee with this email already exists",
        )

    await db.refresh(employee)
    await invalidate(DASHBOARD_CACHE_KEY)

    settings = get_settings()
    response = EmployeeOnboardResponse(
        employee=EmployeePublic.model_validate(employee),
        email_queued=settings.smtp_enabled,
        temporary_password=None if settings.smtp_enabled else temp_password,
    )
    return response, temp_password


async def update_employee_status(
    db: AsyncSession,
    actor: Employee,
    employee_id: uuid.UUID,
    payload: EmployeeStatusUpdate,
) -> EmployeePublic:
    if actor.id == employee_id and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own account",
        )

    result = await db.execute(select(Employee).where(Employee.id == employee_id))
    employee = result.scalar_one_or_none()
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Employee not found",
        )

    previous_status = employee.is_active
    employee.is_active = payload.is_active
    action = "employee.activated" if payload.is_active else "employee.deactivated"
    record_activity(
        db,
        actor_id=actor.id,
        action=action,
        details={
            "employee_id": str(employee.id),
            "from": previous_status,
            "to": payload.is_active,
        },
    )
    await db.commit()
    await db.refresh(employee)
    await invalidate(DASHBOARD_CACHE_KEY)
    return EmployeePublic.model_validate(employee)
