import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.base import UserRole
from app.models.employee import Employee
from app.models.project import Project
from app.models.project_member import ProjectMember


def is_admin(user: Employee) -> bool:
    return user.role == UserRole.ADMIN


def accessible_project_ids_subquery(user_id: uuid.UUID):
    return select(ProjectMember.project_id).where(ProjectMember.employee_id == user_id)


async def ensure_project_access(
    db: AsyncSession,
    user: Employee,
    project_id: uuid.UUID,
) -> Project:
    """Return project if user may view it.

    Admins may access every project. Members must be in project_members.
    """
    project = (
        await db.execute(select(Project).where(Project.id == project_id))
    ).scalar_one_or_none()
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    if is_admin(user):
        return project

    membership = (
        await db.execute(
            select(ProjectMember.project_id).where(
                ProjectMember.project_id == project_id,
                ProjectMember.employee_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this project",
        )
    return project


def ensure_project_not_archived(project: Project, action: str = "modify this project") -> None:
    if project.is_archived:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot {action}: project is archived. Restore it first.",
        )


async def add_project_member_if_missing(
    db: AsyncSession,
    project_id: uuid.UUID,
    employee_id: uuid.UUID,
    added_by: uuid.UUID | None,
) -> None:
    stmt = (
        pg_insert(ProjectMember)
        .values(
            project_id=project_id,
            employee_id=employee_id,
            added_by=added_by,
        )
        .on_conflict_do_nothing(
            index_elements=[ProjectMember.project_id, ProjectMember.employee_id]
        )
    )
    await db.execute(stmt)


async def get_project_member_ids(
    db: AsyncSession, project_id: uuid.UUID
) -> set[uuid.UUID]:
    """Return IDs of active project members plus active admins."""
    member_rows = (
        await db.execute(
            select(Employee.id)
            .join(ProjectMember, ProjectMember.employee_id == Employee.id)
            .where(
                ProjectMember.project_id == project_id,
                Employee.is_active.is_(True),
            )
        )
    ).scalars().all()
    return set(member_rows)


async def get_project_admin_and_member_ids(
    db: AsyncSession, project_id: uuid.UUID
) -> set[uuid.UUID]:
    ids = await get_project_member_ids(db, project_id)
    admin_ids = (
        await db.execute(
            select(Employee.id).where(
                Employee.role == UserRole.ADMIN,
                Employee.is_active.is_(True),
            )
        )
    ).scalars().all()
    ids.update(admin_ids)
    return ids
