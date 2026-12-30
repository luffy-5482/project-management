import uuid
from dataclasses import dataclass, field

from fastapi import HTTPException, status
from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.cache import invalidate
from app.models.base import TaskPriority, TaskStatus, UserRole
from app.models.employee import Employee
from app.models.project import Project
from app.models.task import Task
from app.schemas.employee import EmployeeSummary
from app.schemas.task import (
    SortDir,
    TaskCreate,
    TaskListResponse,
    TaskMoveRequest,
    TaskResponse,
    TaskSortBy,
    TaskUpdate,
)
from app.services.access_service import (
    add_project_member_if_missing,
    ensure_project_access,
    ensure_project_not_archived,
)
from app.services.activity_service import record_activity
from app.services.notification_service import create_notifications

PROJECTS_LIST_KEY = "projects:list"
DASHBOARD_KEY = "dashboard:summary"

_Assignee = aliased(Employee, name="assignee")
_Creator = aliased(Employee, name="creator")


@dataclass
class TaskEmailNotification:
    kind: str  # "assigned" | "updated"
    project_name: str
    task_title: str
    actor_name: str
    priority: str = ""
    status: str = ""
    recipient_email: str = ""
    recipient_name: str = ""
    recipients: list[str] = field(default_factory=list)
    changes: dict[str, str] = field(default_factory=dict)


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _task_select_stmt():
    return (
        select(
            Task,
            Project.name.label("project_name"),
            _Assignee,
            _Creator,
        )
        .join(Project, Project.id == Task.project_id)
        .join(_Creator, _Creator.id == Task.created_by)
        .outerjoin(_Assignee, _Assignee.id == Task.assignee_id)
    )


def _to_task_response(row) -> TaskResponse:
    task, project_name, assignee, creator = row
    return TaskResponse(
        id=task.id,
        project_id=task.project_id,
        project_name=project_name,
        assignee_id=task.assignee_id,
        assignee=EmployeeSummary.model_validate(assignee) if assignee else None,
        created_by=task.created_by,
        creator=EmployeeSummary.model_validate(creator),
        title=task.title,
        description=task.description,
        status=task.status,
        priority=task.priority,
        position=int(task.position or 0),
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


def _priority_rank_expr():
    return case(
        (Task.priority == TaskPriority.CRITICAL, 4),
        (Task.priority == TaskPriority.HIGH, 3),
        (Task.priority == TaskPriority.MEDIUM, 2),
        (Task.priority == TaskPriority.LOW, 1),
        else_=0,
    )


async def _resequence_column(
    db: AsyncSession,
    project_id: uuid.UUID,
    task_status: TaskStatus,
    *,
    moved_task: Task | None = None,
    target_position: int | None = None,
) -> None:
    rows = (
        await db.execute(
            select(Task)
            .where(Task.project_id == project_id, Task.status == task_status)
            .order_by(Task.position.asc(), Task.created_at.asc(), Task.id.asc())
        )
    ).scalars().all()

    ordered = [t for t in rows if moved_task is None or t.id != moved_task.id]
    if moved_task is not None:
        clamped = max(0, min(target_position or 0, len(ordered)))
        ordered.insert(clamped, moved_task)

    for idx, t in enumerate(ordered):
        t.position = idx


async def list_tasks(
    db: AsyncSession,
    user: Employee,
    project_id: uuid.UUID,
    *,
    status_filter: TaskStatus | None = None,
    assignee_id: uuid.UUID | None = None,
    priority_filter: TaskPriority | None = None,
    q: str | None = None,
    sort_by: TaskSortBy = TaskSortBy.CREATED_AT,
    sort_dir: SortDir = SortDir.DESC,
    limit: int = 100,
    offset: int = 0,
) -> TaskListResponse:
    # Enforce strict RBAC view isolation.
    await ensure_project_access(db, user, project_id)

    filters = [Task.project_id == project_id]
    if status_filter is not None:
        filters.append(Task.status == status_filter)
    if assignee_id is not None:
        filters.append(Task.assignee_id == assignee_id)
    if priority_filter is not None:
        filters.append(Task.priority == priority_filter)
    if q is not None and q.strip():
        pattern = f"%{_escape_like(q.strip())}%"
        filters.append(
            or_(
                Task.title.ilike(pattern, escape="\\"),
                Task.description.ilike(pattern, escape="\\"),
            )
        )

    total = int(
        (await db.execute(select(func.count(Task.id)).where(*filters))).scalar_one()
    )

    stmt = _task_select_stmt().where(*filters)
    if sort_by == TaskSortBy.PRIORITY:
        rank = _priority_rank_expr()
        primary_order = rank.asc() if sort_dir == SortDir.ASC else rank.desc()
        stmt = stmt.order_by(primary_order, Task.created_at.desc(), Task.id)
    elif sort_by == TaskSortBy.POSITION:
        primary_order = (
            Task.position.desc() if sort_dir == SortDir.DESC else Task.position.asc()
        )
        stmt = stmt.order_by(primary_order, Task.created_at.asc(), Task.id)
    else:
        primary_order = (
            Task.created_at.asc() if sort_dir == SortDir.ASC else Task.created_at.desc()
        )
        stmt = stmt.order_by(primary_order, Task.id)

    rows = (await db.execute(stmt.limit(limit).offset(offset))).all()
    return TaskListResponse(
        items=[_to_task_response(row) for row in rows],
        total=total,
    )


async def get_task(
    db: AsyncSession,
    user: Employee,
    task_id: uuid.UUID,
) -> TaskResponse:
    row = (await db.execute(_task_select_stmt().where(Task.id == task_id))).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )
    task = row[0]
    await ensure_project_access(db, user, task.project_id)
    return _to_task_response(row)


async def _get_active_assignee(
    db: AsyncSession, assignee_id: uuid.UUID
) -> Employee:
    employee = (
        await db.execute(select(Employee).where(Employee.id == assignee_id))
    ).scalar_one_or_none()
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assignee not found",
        )
    if not employee.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot assign a task to a deactivated employee",
        )
    return employee


async def create_task(
    db: AsyncSession,
    actor: Employee,
    project_id: uuid.UUID,
    payload: TaskCreate,
) -> tuple[TaskResponse, TaskEmailNotification | None]:
    project = (
        await db.execute(select(Project).where(Project.id == project_id))
    ).scalar_one_or_none()
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    ensure_project_not_archived(project, action="create tasks")

    assignee: Employee | None = None
    if payload.assignee_id is not None:
        assignee = await _get_active_assignee(db, payload.assignee_id)
        await add_project_member_if_missing(db, project_id, assignee.id, actor.id)

    next_pos = int(
        (
            await db.execute(
                select(func.coalesce(func.max(Task.position) + 1, 0)).where(
                    Task.project_id == project_id,
                    Task.status == payload.status,
                )
            )
        ).scalar_one()
    )

    task = Task(
        project_id=project_id,
        assignee_id=payload.assignee_id,
        created_by=actor.id,
        title=payload.title,
        description=payload.description,
        status=payload.status,
        priority=payload.priority,
        position=next_pos,
    )
    db.add(task)
    await db.flush()

    record_activity(
        db,
        actor_id=actor.id,
        project_id=project_id,
        task_id=task.id,
        action="task.created",
        details={
            "title": task.title,
            "status": task.status.value,
            "priority": task.priority.value,
            "assignee_id": str(task.assignee_id) if task.assignee_id else None,
        },
    )

    if assignee is not None:
        create_notifications(
            db,
            recipient_ids=[assignee.id],
            actor_id=actor.id,
            notification_type="task_assigned",
            title=f"Task assigned: {task.title}",
            message=f"{actor.name} assigned you to '{task.title}' in {project.name}.",
            project_id=project_id,
            task_id=task.id,
        )

    await db.commit()
    await invalidate(f"project:{project_id}", PROJECTS_LIST_KEY, DASHBOARD_KEY)

    notification: TaskEmailNotification | None = None
    if assignee is not None and assignee.id != actor.id:
        notification = TaskEmailNotification(
            kind="assigned",
            project_name=project.name,
            task_title=task.title,
            actor_name=actor.name,
            priority=task.priority.value,
            status=task.status.value,
            recipient_email=assignee.email,
            recipient_name=assignee.name,
        )

    row = (await db.execute(_task_select_stmt().where(Task.id == task.id))).one()
    return _to_task_response(row), notification


async def update_task(
    db: AsyncSession,
    actor: Employee,
    task_id: uuid.UUID,
    payload: TaskUpdate,
) -> tuple[TaskResponse, list[TaskEmailNotification]]:
    result = await db.execute(
        select(Task, Project)
        .join(Project, Project.id == Task.project_id)
        .where(Task.id == task_id)
    )
    found = result.one_or_none()
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )
    task, project = found

    await ensure_project_access(db, actor, project.id)
    ensure_project_not_archived(project, action="update tasks")

    is_admin = actor.role == UserRole.ADMIN
    is_assignee = task.assignee_id == actor.id
    if not is_admin and not is_assignee:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin or the assigned employee can update this task",
        )

    updates = payload.model_dump(exclude_unset=True)
    if "assignee_id" in updates and not is_admin:
        if updates["assignee_id"] != task.assignee_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only an admin can reassign tasks",
            )
        updates.pop("assignee_id")

    previous_assignee_id = task.assignee_id
    previous_status = task.status
    new_assignee: Employee | None = None
    if "assignee_id" in updates and updates["assignee_id"] is not None:
        new_assignee = await _get_active_assignee(db, updates["assignee_id"])

    changes: dict[str, dict[str, str | None]] = {}
    human_changes: dict[str, str] = {}
    reassigned = False
    status_changed = False

    for field_name, new_value in updates.items():
        old_value = getattr(task, field_name)
        if old_value != new_value:
            old_str = (
                old_value.value
                if isinstance(old_value, (TaskStatus, TaskPriority))
                else (str(old_value) if old_value is not None else None)
            )
            new_str = (
                new_value.value
                if isinstance(new_value, (TaskStatus, TaskPriority))
                else (str(new_value) if new_value is not None else None)
            )
            changes[field_name] = {"from": old_str, "to": new_str}
            human_changes[field_name] = f"{old_str or 'none'} -> {new_str or 'none'}"
            setattr(task, field_name, new_value)
            if field_name == "assignee_id":
                reassigned = True
            elif field_name == "status":
                status_changed = True

    notifications: list[TaskEmailNotification] = []
    if changes:
        if reassigned and new_assignee is not None:
            await add_project_member_if_missing(db, project.id, new_assignee.id, actor.id)

        if status_changed:
            await db.flush()
            await _resequence_column(db, project.id, previous_status)
            await _resequence_column(db, project.id, task.status, moved_task=task, target_position=999999)

        if reassigned:
            action = "task.reassigned"
        elif status_changed:
            action = "task.status_changed"
        else:
            action = "task.updated"

        record_activity(
            db,
            actor_id=actor.id,
            project_id=task.project_id,
            task_id=task.id,
            action=action,
            details={"title": task.title, "changes": changes},
        )

        # In-app notifications
        if reassigned and new_assignee is not None:
            create_notifications(
                db,
                recipient_ids=[new_assignee.id],
                actor_id=actor.id,
                notification_type="task_reassigned",
                title=f"Task assigned: {task.title}",
                message=f"{actor.name} assigned you to '{task.title}' in {project.name}.",
                project_id=project.id,
                task_id=task.id,
            )

        if status_changed:
            status_recipients = {project.created_by, task.created_by}
            if task.assignee_id is not None:
                status_recipients.add(task.assignee_id)
            create_notifications(
                db,
                recipient_ids=status_recipients,
                actor_id=actor.id,
                notification_type="task_status_changed",
                title=f"Status changed: {task.title}",
                message=(
                    f"{actor.name} moved '{task.title}' from "
                    f"{previous_status.value} to {task.status.value}."
                ),
                project_id=project.id,
                task_id=task.id,
            )

        await db.commit()
        await invalidate(f"project:{task.project_id}", PROJECTS_LIST_KEY, DASHBOARD_KEY)

        involved_ids = {project.created_by, task.created_by}
        if task.assignee_id is not None:
            involved_ids.add(task.assignee_id)
        if previous_assignee_id is not None:
            involved_ids.add(previous_assignee_id)

        users_rows = (
            await db.execute(
                select(Employee.id, Employee.email, Employee.name, Employee.is_active).where(
                    Employee.id.in_(involved_ids)
                )
            )
        ).all()
        users_by_id = {u.id: u for u in users_rows}

        if reassigned and new_assignee is not None and new_assignee.id != actor.id:
            notifications.append(
                TaskEmailNotification(
                    kind="assigned",
                    project_name=project.name,
                    task_title=task.title,
                    actor_name=actor.name,
                    priority=task.priority.value,
                    status=task.status.value,
                    recipient_email=new_assignee.email,
                    recipient_name=new_assignee.name,
                )
            )

        update_recipients = [
            u.email
            for uid, u in users_by_id.items()
            if u.is_active
            and uid != actor.id
            and not (reassigned and new_assignee is not None and uid == new_assignee.id)
        ]
        if update_recipients:
            notifications.append(
                TaskEmailNotification(
                    kind="updated",
                    project_name=project.name,
                    task_title=task.title,
                    actor_name=actor.name,
                    recipients=update_recipients,
                    changes=human_changes,
                )
            )

    row = (await db.execute(_task_select_stmt().where(Task.id == task.id))).one()
    return _to_task_response(row), notifications


async def move_task(
    db: AsyncSession,
    actor: Employee,
    task_id: uuid.UUID,
    payload: TaskMoveRequest,
) -> TaskResponse:
    """Persist Kanban column status + card position atomically with RBAC checks."""
    found = (
        await db.execute(
            select(Task, Project)
            .join(Project, Project.id == Task.project_id)
            .where(Task.id == task_id)
        )
    ).one_or_none()
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )
    task, project = found

    await ensure_project_access(db, actor, project.id)
    ensure_project_not_archived(project, action="move tasks on the board")

    if actor.role != UserRole.ADMIN and task.assignee_id != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin or the assigned employee can move this task",
        )

    old_status = task.status
    old_position = task.position
    task.status = payload.status
    await db.flush()

    if old_status != payload.status:
        await _resequence_column(db, project.id, old_status)
    await _resequence_column(
        db,
        project.id,
        payload.status,
        moved_task=task,
        target_position=payload.position,
    )

    if old_status != payload.status or old_position != task.position:
        record_activity(
            db,
            actor_id=actor.id,
            project_id=project.id,
            task_id=task.id,
            action="task.status_changed" if old_status != payload.status else "task.reordered",
            details={
                "title": task.title,
                "from_status": old_status.value,
                "to_status": payload.status.value,
                "position": task.position,
            },
        )
        if old_status != payload.status:
            recipients = {project.created_by, task.created_by}
            if task.assignee_id is not None:
                recipients.add(task.assignee_id)
            create_notifications(
                db,
                recipient_ids=recipients,
                actor_id=actor.id,
                notification_type="task_status_changed",
                title=f"Status changed: {task.title}",
                message=(
                    f"{actor.name} moved '{task.title}' from "
                    f"{old_status.value} to {payload.status.value}."
                ),
                project_id=project.id,
                task_id=task.id,
            )

    await db.commit()
    await invalidate(f"project:{project.id}", PROJECTS_LIST_KEY, DASHBOARD_KEY)

    row = (await db.execute(_task_select_stmt().where(Task.id == task.id))).one()
    return _to_task_response(row)


async def delete_task(
    db: AsyncSession,
    actor: Employee,
    task_id: uuid.UUID,
) -> None:
    found = (
        await db.execute(
            select(Task, Project)
            .join(Project, Project.id == Task.project_id)
            .where(Task.id == task_id)
        )
    ).one_or_none()
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )
    task, project = found
    ensure_project_not_archived(project, action="delete tasks")

    project_id = task.project_id
    record_activity(
        db,
        actor_id=actor.id,
        project_id=project_id,
        task_id=None,
        action="task.deleted",
        details={"task_id": str(task.id), "title": task.title},
    )
    await db.delete(task)
    await db.commit()
    await invalidate(f"project:{project_id}", PROJECTS_LIST_KEY, DASHBOARD_KEY)
