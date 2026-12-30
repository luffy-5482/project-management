import re
import uuid

from fastapi import HTTPException, status
from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.cache import invalidate
from app.models.activity_log import ActivityLog
from app.models.base import IssueSeverity, IssueStatus, UserRole
from app.models.employee import Employee
from app.models.issue import Issue, IssueComment
from app.models.project import Project
from app.models.task import Task
from app.schemas.employee import EmployeeSummary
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
from app.services.access_service import (
    add_project_member_if_missing,
    ensure_project_access,
    ensure_project_not_archived,
    get_project_admin_and_member_ids,
)
from app.services.activity_service import record_activity
from app.services.notification_service import create_notifications

DASHBOARD_KEY = "dashboard:summary"

_Reporter = aliased(Employee, name="issue_reporter")
_Assignee = aliased(Employee, name="issue_assignee")
_MENTION_RE = re.compile(r"@([A-Za-z0-9._%+\-]+(?:@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})?)")


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _severity_rank_expr():
    return case(
        (Issue.severity == IssueSeverity.CRITICAL, 4),
        (Issue.severity == IssueSeverity.HIGH, 3),
        (Issue.severity == IssueSeverity.MEDIUM, 2),
        (Issue.severity == IssueSeverity.LOW, 1),
        else_=0,
    )


def _issue_select_stmt():
    comment_count_sq = (
        select(func.count(IssueComment.id))
        .where(IssueComment.issue_id == Issue.id)
        .correlate(Issue)
        .scalar_subquery()
    )
    return (
        select(
            Issue,
            Project.name.label("project_name"),
            Task.title.label("task_title"),
            _Reporter,
            _Assignee,
            comment_count_sq.label("comment_count"),
        )
        .join(Project, Project.id == Issue.project_id)
        .join(_Reporter, _Reporter.id == Issue.reporter_id)
        .outerjoin(Task, Task.id == Issue.task_id)
        .outerjoin(_Assignee, _Assignee.id == Issue.assignee_id)
    )


def _to_issue_response(row) -> IssueResponse:
    issue, project_name, task_title, reporter, assignee, comment_count = row
    return IssueResponse(
        id=issue.id,
        project_id=issue.project_id,
        project_name=project_name,
        task_id=issue.task_id,
        task_title=task_title,
        reporter_id=issue.reporter_id,
        reporter=EmployeeSummary.model_validate(reporter),
        assignee_id=issue.assignee_id,
        assignee=EmployeeSummary.model_validate(assignee) if assignee else None,
        title=issue.title,
        description=issue.description,
        severity=issue.severity,
        status=issue.status,
        comment_count=int(comment_count or 0),
        created_at=issue.created_at,
        updated_at=issue.updated_at,
    )


async def _validate_task_in_project(
    db: AsyncSession, project_id: uuid.UUID, task_id: uuid.UUID
) -> Task:
    task = (
        await db.execute(select(Task).where(Task.id == task_id))
    ).scalar_one_or_none()
    if task is None or task.project_id != project_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Linked task does not exist in this project",
        )
    return task


async def _get_active_employee(db: AsyncSession, employee_id: uuid.UUID) -> Employee:
    emp = (
        await db.execute(select(Employee).where(Employee.id == employee_id))
    ).scalar_one_or_none()
    if emp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assignee not found",
        )
    if not emp.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot assign an issue to a deactivated employee",
        )
    return emp


async def list_issues(
    db: AsyncSession,
    user: Employee,
    project_id: uuid.UUID,
    *,
    status_filter: IssueStatus | None = None,
    severity_filter: IssueSeverity | None = None,
    assignee_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
    q: str | None = None,
    sort_by: IssueSortBy = IssueSortBy.CREATED_AT,
    sort_dir: SortDir = SortDir.DESC,
    limit: int = 100,
    offset: int = 0,
) -> IssueListResponse:
    await ensure_project_access(db, user, project_id)

    filters = [Issue.project_id == project_id]
    if status_filter is not None:
        filters.append(Issue.status == status_filter)
    if severity_filter is not None:
        filters.append(Issue.severity == severity_filter)
    if assignee_id is not None:
        filters.append(Issue.assignee_id == assignee_id)
    if task_id is not None:
        filters.append(Issue.task_id == task_id)
    if q is not None and q.strip():
        pattern = f"%{_escape_like(q.strip())}%"
        filters.append(
            or_(
                Issue.title.ilike(pattern, escape="\\"),
                Issue.description.ilike(pattern, escape="\\"),
            )
        )

    total = int(
        (await db.execute(select(func.count(Issue.id)).where(*filters))).scalar_one()
    )

    stmt = _issue_select_stmt().where(*filters)
    if sort_by == IssueSortBy.SEVERITY:
        rank = _severity_rank_expr()
        primary_order = rank.asc() if sort_dir == SortDir.ASC else rank.desc()
        stmt = stmt.order_by(primary_order, Issue.created_at.desc(), Issue.id)
    else:
        primary_order = (
            Issue.created_at.asc() if sort_dir == SortDir.ASC else Issue.created_at.desc()
        )
        stmt = stmt.order_by(primary_order, Issue.id)

    rows = (await db.execute(stmt.limit(limit).offset(offset))).all()
    return IssueListResponse(
        items=[_to_issue_response(row) for row in rows],
        total=total,
    )


async def get_issue(
    db: AsyncSession,
    user: Employee,
    issue_id: uuid.UUID,
) -> IssueResponse:
    row = (await db.execute(_issue_select_stmt().where(Issue.id == issue_id))).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Issue not found",
        )
    issue = row[0]
    await ensure_project_access(db, user, issue.project_id)
    return _to_issue_response(row)


async def create_issue(
    db: AsyncSession,
    actor: Employee,
    project_id: uuid.UUID,
    payload: IssueCreate,
) -> IssueResponse:
    project = await ensure_project_access(db, actor, project_id)
    ensure_project_not_archived(project, action="raise issues")

    if payload.task_id is not None:
        await _validate_task_in_project(db, project_id, payload.task_id)

    assignee: Employee | None = None
    if payload.assignee_id is not None:
        assignee = await _get_active_employee(db, payload.assignee_id)
        await add_project_member_if_missing(db, project_id, assignee.id, actor.id)

    issue = Issue(
        project_id=project_id,
        task_id=payload.task_id,
        reporter_id=actor.id,
        assignee_id=payload.assignee_id,
        title=payload.title,
        description=payload.description,
        severity=payload.severity,
        status=IssueStatus.OPEN,
    )
    db.add(issue)
    await db.flush()

    record_activity(
        db,
        actor_id=actor.id,
        project_id=project_id,
        task_id=payload.task_id,
        issue_id=issue.id,
        action="issue.created",
        details={
            "title": issue.title,
            "severity": issue.severity.value,
            "assignee_id": str(issue.assignee_id) if issue.assignee_id else None,
        },
    )

    # Notify project members (and admins) when an issue is raised
    member_ids = await get_project_admin_and_member_ids(db, project_id)
    create_notifications(
        db,
        recipient_ids=member_ids - ({assignee.id} if assignee else set()),
        actor_id=actor.id,
        notification_type="issue_raised",
        title=f"Issue raised: {issue.title}",
        message=f"{actor.name} raised a {issue.severity.value} issue in {project.name}.",
        project_id=project_id,
        task_id=payload.task_id,
        issue_id=issue.id,
    )
    if assignee is not None:
        create_notifications(
            db,
            recipient_ids=[assignee.id],
            actor_id=actor.id,
            notification_type="issue_assigned",
            title=f"Issue assigned: {issue.title}",
            message=f"{actor.name} assigned you to issue '{issue.title}' in {project.name}.",
            project_id=project_id,
            task_id=payload.task_id,
            issue_id=issue.id,
        )

    await db.commit()
    await invalidate(DASHBOARD_KEY)

    row = (await db.execute(_issue_select_stmt().where(Issue.id == issue.id))).one()
    return _to_issue_response(row)


async def update_issue(
    db: AsyncSession,
    actor: Employee,
    issue_id: uuid.UUID,
    payload: IssueUpdate,
) -> IssueResponse:
    found = (
        await db.execute(
            select(Issue, Project)
            .join(Project, Project.id == Issue.project_id)
            .where(Issue.id == issue_id)
        )
    ).one_or_none()
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Issue not found",
        )
    issue, project = found
    await ensure_project_access(db, actor, project.id)
    ensure_project_not_archived(project, action="update issues")

    is_admin = actor.role == UserRole.ADMIN
    is_involved = issue.assignee_id == actor.id or issue.reporter_id == actor.id
    if not is_admin and not is_involved:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin, the reporter, or the assignee can update this issue",
        )

    updates = payload.model_dump(exclude_unset=True)
    if "assignee_id" in updates and not is_admin and issue.reporter_id != actor.id:
        if updates["assignee_id"] != issue.assignee_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only an admin or reporter can reassign issues",
            )
        updates.pop("assignee_id")

    if "task_id" in updates and updates["task_id"] is not None:
        await _validate_task_in_project(db, project.id, updates["task_id"])

    new_assignee: Employee | None = None
    if "assignee_id" in updates and updates["assignee_id"] is not None:
        new_assignee = await _get_active_employee(db, updates["assignee_id"])

    changes: dict[str, dict[str, str | None]] = {}
    reassigned = False
    status_changed = False

    for field_name, new_value in updates.items():
        old_value = getattr(issue, field_name)
        if old_value != new_value:
            old_str = (
                old_value.value
                if isinstance(old_value, (IssueStatus, IssueSeverity))
                else (str(old_value) if old_value is not None else None)
            )
            new_str = (
                new_value.value
                if isinstance(new_value, (IssueStatus, IssueSeverity))
                else (str(new_value) if new_value is not None else None)
            )
            changes[field_name] = {"from": old_str, "to": new_str}
            setattr(issue, field_name, new_value)
            if field_name == "assignee_id":
                reassigned = True
            elif field_name == "status":
                status_changed = True

    if changes:
        if reassigned and new_assignee is not None:
            await add_project_member_if_missing(db, project.id, new_assignee.id, actor.id)

        action = (
            "issue.reassigned"
            if reassigned
            else "issue.status_changed"
            if status_changed
            else "issue.updated"
        )
        record_activity(
            db,
            actor_id=actor.id,
            project_id=project.id,
            task_id=issue.task_id,
            issue_id=issue.id,
            action=action,
            details={"title": issue.title, "changes": changes},
        )

        if reassigned and new_assignee is not None:
            create_notifications(
                db,
                recipient_ids=[new_assignee.id],
                actor_id=actor.id,
                notification_type="issue_assigned",
                title=f"Issue assigned: {issue.title}",
                message=f"{actor.name} assigned you to issue '{issue.title}' in {project.name}.",
                project_id=project.id,
                task_id=issue.task_id,
                issue_id=issue.id,
            )

        if status_changed:
            recipients = {issue.reporter_id}
            if issue.assignee_id is not None:
                recipients.add(issue.assignee_id)
            create_notifications(
                db,
                recipient_ids=recipients,
                actor_id=actor.id,
                notification_type="issue_status_changed",
                title=f"Issue status changed: {issue.title}",
                message=f"{actor.name} updated issue '{issue.title}' status to {issue.status.value}.",
                project_id=project.id,
                task_id=issue.task_id,
                issue_id=issue.id,
            )

        await db.commit()
        await invalidate(DASHBOARD_KEY)

    row = (await db.execute(_issue_select_stmt().where(Issue.id == issue.id))).one()
    return _to_issue_response(row)


async def reopen_issue(
    db: AsyncSession,
    actor: Employee,
    issue_id: uuid.UUID,
) -> IssueResponse:
    found = (
        await db.execute(
            select(Issue, Project)
            .join(Project, Project.id == Issue.project_id)
            .where(Issue.id == issue_id)
        )
    ).one_or_none()
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Issue not found",
        )
    issue, project = found
    await ensure_project_access(db, actor, project.id)
    ensure_project_not_archived(project, action="reopen issues")

    if issue.status not in (IssueStatus.RESOLVED, IssueStatus.CLOSED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only resolved or closed issues can be reopened",
        )

    previous_status = issue.status
    issue.status = IssueStatus.OPEN
    record_activity(
        db,
        actor_id=actor.id,
        project_id=project.id,
        task_id=issue.task_id,
        issue_id=issue.id,
        action="issue.reopened",
        details={"title": issue.title, "from": previous_status.value, "to": "open"},
    )
    recipients = {issue.reporter_id}
    if issue.assignee_id is not None:
        recipients.add(issue.assignee_id)
    create_notifications(
        db,
        recipient_ids=recipients,
        actor_id=actor.id,
        notification_type="issue_reopened",
        title=f"Issue reopened: {issue.title}",
        message=f"{actor.name} reopened issue '{issue.title}' in {project.name}.",
        project_id=project.id,
        task_id=issue.task_id,
        issue_id=issue.id,
    )
    await db.commit()
    await invalidate(DASHBOARD_KEY)

    row = (await db.execute(_issue_select_stmt().where(Issue.id == issue.id))).one()
    return _to_issue_response(row)


async def delete_issue(
    db: AsyncSession,
    actor: Employee,
    issue_id: uuid.UUID,
) -> None:
    found = (
        await db.execute(
            select(Issue, Project)
            .join(Project, Project.id == Issue.project_id)
            .where(Issue.id == issue_id)
        )
    ).one_or_none()
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Issue not found",
        )
    issue, project = found
    ensure_project_not_archived(project, action="delete issues")

    record_activity(
        db,
        actor_id=actor.id,
        project_id=project.id,
        task_id=issue.task_id,
        issue_id=None,
        action="issue.deleted",
        details={"issue_id": str(issue.id), "title": issue.title},
    )
    await db.delete(issue)
    await db.commit()
    await invalidate(DASHBOARD_KEY)


async def list_issue_comments(
    db: AsyncSession,
    user: Employee,
    issue_id: uuid.UUID,
) -> list[IssueCommentResponse]:
    issue = (
        await db.execute(select(Issue).where(Issue.id == issue_id))
    ).scalar_one_or_none()
    if issue is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Issue not found",
        )
    await ensure_project_access(db, user, issue.project_id)

    rows = (
        await db.execute(
            select(IssueComment, Employee)
            .join(Employee, Employee.id == IssueComment.author_id)
            .where(IssueComment.issue_id == issue_id)
            .order_by(IssueComment.created_at.asc(), IssueComment.id.asc())
        )
    ).all()
    return [
        IssueCommentResponse(
            id=c.id,
            issue_id=c.issue_id,
            author=EmployeeSummary.model_validate(emp),
            body=c.body,
            created_at=c.created_at,
            updated_at=c.updated_at,
        )
        for c, emp in rows
    ]


async def _find_mentioned_member_ids(
    db: AsyncSession,
    project_id: uuid.UUID,
    body: str,
) -> set[uuid.UUID]:
    tokens = {m.lower() for m in _MENTION_RE.findall(body)}
    if not tokens:
        return set()

    allowed_ids = await get_project_admin_and_member_ids(db, project_id)
    if not allowed_ids:
        return set()

    employees = (
        await db.execute(
            select(Employee.id, Employee.email, Employee.name).where(
                Employee.id.in_(allowed_ids),
                Employee.is_active.is_(True),
            )
        )
    ).all()

    matched: set[uuid.UUID] = set()
    for emp_id, email, name in employees:
        email_lower = email.lower()
        local_part = email_lower.split("@", 1)[0]
        first_name = name.strip().split()[0].lower() if name.strip() else ""
        if email_lower in tokens or local_part in tokens or (first_name and first_name in tokens):
            matched.add(emp_id)
    return matched


async def add_issue_comment(
    db: AsyncSession,
    actor: Employee,
    issue_id: uuid.UUID,
    payload: IssueCommentCreate,
) -> IssueCommentResponse:
    found = (
        await db.execute(
            select(Issue, Project)
            .join(Project, Project.id == Issue.project_id)
            .where(Issue.id == issue_id)
        )
    ).one_or_none()
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Issue not found",
        )
    issue, project = found
    await ensure_project_access(db, actor, project.id)
    ensure_project_not_archived(project, action="comment on issues")

    comment = IssueComment(
        issue_id=issue.id,
        author_id=actor.id,
        body=payload.body,
    )
    db.add(comment)
    await db.flush()

    record_activity(
        db,
        actor_id=actor.id,
        project_id=project.id,
        task_id=issue.task_id,
        issue_id=issue.id,
        action="issue.commented",
        details={"title": issue.title, "comment_id": str(comment.id)},
    )

    mentioned_ids = await _find_mentioned_member_ids(db, project.id, payload.body)
    if mentioned_ids:
        create_notifications(
            db,
            recipient_ids=mentioned_ids,
            actor_id=actor.id,
            notification_type="comment_mention",
            title=f"Mentioned in issue: {issue.title}",
            message=f"{actor.name} mentioned you in '{issue.title}': {payload.body[:140]}",
            project_id=project.id,
            task_id=issue.task_id,
            issue_id=issue.id,
        )

    await db.commit()
    await db.refresh(comment)
    await invalidate(DASHBOARD_KEY)

    return IssueCommentResponse(
        id=comment.id,
        issue_id=comment.issue_id,
        author=EmployeeSummary.model_validate(actor),
        body=comment.body,
        created_at=comment.created_at,
        updated_at=comment.updated_at,
    )


async def list_issue_activity(
    db: AsyncSession,
    user: Employee,
    issue_id: uuid.UUID,
) -> list[IssueActivityResponse]:
    issue = (
        await db.execute(select(Issue).where(Issue.id == issue_id))
    ).scalar_one_or_none()
    if issue is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Issue not found",
        )
    await ensure_project_access(db, user, issue.project_id)

    rows = (
        await db.execute(
            select(ActivityLog, Employee.name.label("actor_name"))
            .join(Employee, Employee.id == ActivityLog.actor_id)
            .where(ActivityLog.issue_id == issue_id)
            .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
        )
    ).all()
    return [
        IssueActivityResponse(
            id=log.id,
            actor_id=log.actor_id,
            actor_name=actor_name,
            action=log.action,
            details=log.details or {},
            created_at=log.created_at,
        )
        for log, actor_name in rows
    ]
