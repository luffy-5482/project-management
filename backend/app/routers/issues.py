import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user, require_role
from app.models.base import IssueSeverity, IssueStatus, UserRole
from app.models.employee import Employee
from app.schemas.issue import (
    IssueActivityResponse,
    IssueCommentCreate,
    IssueCommentResponse,
    IssueCreate,
    IssueListResponse,
    IssueResponse,
    IssueSortBy,
    IssueUpdate,
)
from app.schemas.task import SortDir
from app.services import issue_service

router = APIRouter(prefix="/api", tags=["issues"])


@router.get("/projects/{project_id}/issues", response_model=IssueListResponse)
async def list_project_issues(
    project_id: uuid.UUID,
    status_filter: IssueStatus | None = Query(None, alias="status"),
    severity_filter: IssueSeverity | None = Query(None, alias="severity"),
    assignee_id: uuid.UUID | None = Query(None),
    task_id: uuid.UUID | None = Query(None),
    q: str | None = Query(None, max_length=200),
    sort_by: IssueSortBy = Query(IssueSortBy.CREATED_AT),
    sort_dir: SortDir = Query(SortDir.DESC),
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> IssueListResponse:
    return await issue_service.list_issues(
        db,
        current_user,
        project_id,
        status_filter=status_filter,
        severity_filter=severity_filter,
        assignee_id=assignee_id,
        task_id=task_id,
        q=q,
        sort_by=sort_by,
        sort_dir=sort_dir,
        limit=limit,
        offset=offset,
    )


@router.get("/issues/{issue_id}", response_model=IssueResponse)
async def get_issue(
    issue_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> IssueResponse:
    return await issue_service.get_issue(db, current_user, issue_id)


@router.post(
    "/projects/{project_id}/issues",
    response_model=IssueResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_issue(
    project_id: uuid.UUID,
    payload: IssueCreate,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> IssueResponse:
    return await issue_service.create_issue(db, current_user, project_id, payload)


@router.patch("/issues/{issue_id}", response_model=IssueResponse)
async def update_issue(
    issue_id: uuid.UUID,
    payload: IssueUpdate,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> IssueResponse:
    return await issue_service.update_issue(db, current_user, issue_id, payload)


@router.post("/issues/{issue_id}/reopen", response_model=IssueResponse)
async def reopen_issue(
    issue_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> IssueResponse:
    return await issue_service.reopen_issue(db, current_user, issue_id)


@router.delete("/issues/{issue_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_issue(
    issue_id: uuid.UUID,
    admin_user: Employee = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> None:
    await issue_service.delete_issue(db, admin_user, issue_id)


@router.get("/issues/{issue_id}/comments", response_model=list[IssueCommentResponse])
async def list_issue_comments(
    issue_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[IssueCommentResponse]:
    return await issue_service.list_issue_comments(db, current_user, issue_id)


@router.post(
    "/issues/{issue_id}/comments",
    response_model=IssueCommentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_issue_comment(
    issue_id: uuid.UUID,
    payload: IssueCommentCreate,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> IssueCommentResponse:
    return await issue_service.add_issue_comment(db, current_user, issue_id, payload)


@router.get("/issues/{issue_id}/activity", response_model=list[IssueActivityResponse])
async def list_issue_activity(
    issue_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[IssueActivityResponse]:
    return await issue_service.list_issue_activity(db, current_user, issue_id)
