import uuid
from collections.abc import Iterable
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models.employee import Employee
from app.models.notification import Notification
from app.models.project import Project
from app.schemas.notification import (
    NotificationListResponse,
    NotificationResponse,
    UnreadCountResponse,
)

_Actor = aliased(Employee, name="notif_actor")


def create_notifications(
    db: AsyncSession,
    *,
    recipient_ids: Iterable[uuid.UUID],
    actor_id: uuid.UUID | None,
    notification_type: str,
    title: str,
    message: str,
    project_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
    issue_id: uuid.UUID | None = None,
) -> list[Notification]:
    """Attach Notification rows for recipients (excluding actor). Caller commits."""
    unique_recipients = {rid for rid in recipient_ids if rid is not None and rid != actor_id}
    created: list[Notification] = []
    for rid in unique_recipients:
        notif = Notification(
            recipient_id=rid,
            actor_id=actor_id,
            project_id=project_id,
            task_id=task_id,
            issue_id=issue_id,
            type=notification_type,
            title=title[:200],
            message=message,
            is_read=False,
        )
        db.add(notif)
        created.append(notif)
    return created


async def list_notifications(
    db: AsyncSession,
    user: Employee,
    *,
    unread_only: bool = False,
    read_status: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> NotificationListResponse:
    """Strictly scoped to current user's own notifications."""
    filters = [Notification.recipient_id == user.id]
    if read_status == "unread" or unread_only:
        filters.append(Notification.is_read.is_(False))
    elif read_status == "read":
        filters.append(Notification.is_read.is_(True))

    total = int(
        (await db.execute(select(func.count(Notification.id)).where(*filters))).scalar_one()
    )
    unread_count = int(
        (
            await db.execute(
                select(func.count(Notification.id)).where(
                    Notification.recipient_id == user.id,
                    Notification.is_read.is_(False),
                )
            )
        ).scalar_one()
    )

    stmt = (
        select(
            Notification,
            _Actor.name.label("actor_name"),
            Project.name.label("project_name"),
        )
        .outerjoin(_Actor, _Actor.id == Notification.actor_id)
        .outerjoin(Project, Project.id == Notification.project_id)
        .where(*filters)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = (await db.execute(stmt)).all()

    return NotificationListResponse(
        items=[
            NotificationResponse(
                id=n.id,
                recipient_id=n.recipient_id,
                actor_id=n.actor_id,
                actor_name=actor_name,
                project_id=n.project_id,
                project_name=project_name,
                task_id=n.task_id,
                issue_id=n.issue_id,
                type=n.type,
                title=n.title,
                message=n.message,
                is_read=n.is_read,
                read_at=n.read_at,
                created_at=n.created_at,
            )
            for n, actor_name, project_name in rows
        ],
        total=total,
        unread_count=unread_count,
    )


async def get_unread_count(db: AsyncSession, user: Employee) -> UnreadCountResponse:
    count = int(
        (
            await db.execute(
                select(func.count(Notification.id)).where(
                    Notification.recipient_id == user.id,
                    Notification.is_read.is_(False),
                )
            )
        ).scalar_one()
    )
    return UnreadCountResponse(unread_count=count)


async def mark_notification_read(
    db: AsyncSession,
    user: Employee,
    notification_id: uuid.UUID,
) -> NotificationResponse:
    notif = (
        await db.execute(
            select(Notification).where(Notification.id == notification_id)
        )
    ).scalar_one_or_none()
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found",
        )
    if notif.recipient_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view or modify your own notifications",
        )

    if not notif.is_read:
        notif.is_read = True
        notif.read_at = datetime.now(timezone.utc)
        await db.commit()

    row = (
        await db.execute(
            select(
                Notification,
                _Actor.name.label("actor_name"),
                Project.name.label("project_name"),
            )
            .outerjoin(_Actor, _Actor.id == Notification.actor_id)
            .outerjoin(Project, Project.id == Notification.project_id)
            .where(Notification.id == notif.id)
        )
    ).one()
    n, actor_name, project_name = row
    return NotificationResponse(
        id=n.id,
        recipient_id=n.recipient_id,
        actor_id=n.actor_id,
        actor_name=actor_name,
        project_id=n.project_id,
        project_name=project_name,
        task_id=n.task_id,
        issue_id=n.issue_id,
        type=n.type,
        title=n.title,
        message=n.message,
        is_read=n.is_read,
        read_at=n.read_at,
        created_at=n.created_at,
    )


async def mark_notification_unread(
    db: AsyncSession,
    user: Employee,
    notification_id: uuid.UUID,
) -> NotificationResponse:
    notif = (
        await db.execute(
            select(Notification).where(Notification.id == notification_id)
        )
    ).scalar_one_or_none()
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found",
        )
    if notif.recipient_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view or modify your own notifications",
        )

    if notif.is_read:
        notif.is_read = False
        notif.read_at = None
        await db.commit()

    row = (
        await db.execute(
            select(
                Notification,
                _Actor.name.label("actor_name"),
                Project.name.label("project_name"),
            )
            .outerjoin(_Actor, _Actor.id == Notification.actor_id)
            .outerjoin(Project, Project.id == Notification.project_id)
            .where(Notification.id == notif.id)
        )
    ).one()
    n, actor_name, project_name = row
    return NotificationResponse(
        id=n.id,
        recipient_id=n.recipient_id,
        actor_id=n.actor_id,
        actor_name=actor_name,
        project_id=n.project_id,
        project_name=project_name,
        task_id=n.task_id,
        issue_id=n.issue_id,
        type=n.type,
        title=n.title,
        message=n.message,
        is_read=n.is_read,
        read_at=n.read_at,
        created_at=n.created_at,
    )


async def mark_all_read(db: AsyncSession, user: Employee) -> UnreadCountResponse:
    await db.execute(
        update(Notification)
        .where(
            Notification.recipient_id == user.id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True, read_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return UnreadCountResponse(unread_count=0)
