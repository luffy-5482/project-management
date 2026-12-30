import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user, require_role
from app.models.base import TaskPriority, TaskStatus, UserRole
from app.models.employee import Employee
from app.schemas.task import (
    SortDir,
    TaskCreate,
    TaskListResponse,
    TaskMoveRequest,
    TaskResponse,
    TaskSortBy,
    TaskUpdate,
)
from app.services import email_service, task_service

router = APIRouter(prefix="/api", tags=["tasks"])


def _queue_task_notifications(
    background_tasks: BackgroundTasks,
    notifications: list[task_service.TaskEmailNotification],
) -> None:
    for item in notifications:
        if item.kind == "assigned":
            background_tasks.add_task(
                email_service.send_task_assigned_email,
                item.recipient_email,
                item.recipient_name,
                item.project_name,
                item.task_title,
                item.priority,
                item.status,
                item.actor_name,
            )
        elif item.kind == "updated":
            background_tasks.add_task(
                email_service.send_task_updated_email,
                item.recipients,
                item.project_name,
                item.task_title,
                item.actor_name,
                item.changes,
            )


@router.get("/projects/{project_id}/tasks", response_model=TaskListResponse)
async def list_project_tasks(
    project_id: uuid.UUID,
    status_filter: TaskStatus | None = Query(None, alias="status"),
    assignee_id: uuid.UUID | None = Query(None),
    priority_filter: TaskPriority | None = Query(None, alias="priority"),
    q: str | None = Query(None, max_length=200),
    sort_by: TaskSortBy = Query(TaskSortBy.CREATED_AT),
    sort_dir: SortDir = Query(SortDir.DESC),
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TaskListResponse:
    return await task_service.list_tasks(
        db,
        current_user,
        project_id,
        status_filter=status_filter,
        assignee_id=assignee_id,
        priority_filter=priority_filter,
        q=q,
        sort_by=sort_by,
        sort_dir=sort_dir,
        limit=limit,
        offset=offset,
    )


@router.get("/tasks/{task_id}", response_model=TaskResponse)
async def get_task(
    task_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TaskResponse:
    return await task_service.get_task(db, current_user, task_id)


@router.post(
    "/projects/{project_id}/tasks",
    response_model=TaskResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_task(
    project_id: uuid.UUID,
    payload: TaskCreate,
    background_tasks: BackgroundTasks,
    admin_user: Employee = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> TaskResponse:
    task, notification = await task_service.create_task(
        db, admin_user, project_id, payload
    )
    if notification is not None:
        _queue_task_notifications(background_tasks, [notification])
    return task


@router.patch("/tasks/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: uuid.UUID,
    payload: TaskUpdate,
    background_tasks: BackgroundTasks,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TaskResponse:
    task, notifications = await task_service.update_task(
        db, current_user, task_id, payload
    )
    if notifications:
        _queue_task_notifications(background_tasks, notifications)
    return task


@router.patch("/tasks/{task_id}/move", response_model=TaskResponse)
async def move_task(
    task_id: uuid.UUID,
    payload: TaskMoveRequest,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TaskResponse:
    return await task_service.move_task(db, current_user, task_id, payload)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    task_id: uuid.UUID,
    admin_user: Employee = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> None:
    await task_service.delete_task(db, admin_user, task_id)
