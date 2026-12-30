import os
import re
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import invalidate
from app.core.config import get_settings
from app.models.attachment import Attachment
from app.models.base import UserRole
from app.models.employee import Employee
from app.models.issue import Issue
from app.models.project import Project
from app.models.task import Task
from app.schemas.attachment import AttachmentListResponse, AttachmentResponse
from app.services.access_service import (
    ensure_project_access,
    ensure_project_not_archived,
)
from app.services.activity_service import record_activity

_SAFE_NAME_RE = re.compile(r"[^\w.\- ()]+")


def _detect_file_type(header: bytes) -> tuple[str, str, bool]:
    """Verify file type solely from magic bytes (never trust filename/Content-Type)."""
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png", True
    if header.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg", True
    if header.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif", ".gif", True
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "image/webp", ".webp", True
    if header.startswith(b"%PDF-"):
        return "application/pdf", ".pdf", False
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Unsupported file type. Only PNG, JPEG, GIF, WebP images and PDF documents are allowed.",
    )


def _sanitize_filename(raw_name: str | None, fallback_ext: str) -> str:
    base = os.path.basename((raw_name or "").replace("\\", "/")).strip()
    base = _SAFE_NAME_RE.sub("_", base).strip(". ")
    if not base:
        return f"attachment{fallback_ext}"
    return base[:255]


def _upload_root() -> Path:
    root = Path(get_settings().upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _resolve_storage_path(storage_key: str) -> Path:
    root = _upload_root()
    candidate = (root / storage_key).resolve()
    if not candidate.is_relative_to(root):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage key",
        )
    return candidate


async def _read_validated_upload(file: UploadFile) -> tuple[bytes, str, str, bool, str]:
    max_bytes = get_settings().upload_max_bytes
    chunks: list[bytes] = []
    total = 0
    chunk_size = 64 * 1024

    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB",
            )
        chunks.append(chunk)

    if total == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty",
        )

    content = b"".join(chunks)
    mime_type, ext, is_image = _detect_file_type(content[:16])
    display_name = _sanitize_filename(file.filename, ext)
    return content, mime_type, ext, is_image, display_name


def _to_response(att: Attachment, uploader_name: str) -> AttachmentResponse:
    return AttachmentResponse(
        id=att.id,
        project_id=att.project_id,
        task_id=att.task_id,
        issue_id=att.issue_id,
        uploaded_by=att.uploaded_by,
        uploader_name=uploader_name,
        original_filename=att.original_filename,
        mime_type=att.mime_type,
        file_size=int(att.file_size),
        is_image=att.mime_type.startswith("image/"),
        created_at=att.created_at,
    )


async def upload_project_attachment(
    db: AsyncSession,
    actor: Employee,
    project_id: uuid.UUID,
    file: UploadFile,
) -> AttachmentResponse:
    project = await ensure_project_access(db, actor, project_id)
    ensure_project_not_archived(project, action="upload attachments")
    return await _save_attachment(db, actor, project_id=project_id, task_id=None, file=file)


async def upload_task_attachment(
    db: AsyncSession,
    actor: Employee,
    task_id: uuid.UUID,
    file: UploadFile,
) -> AttachmentResponse:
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
    ensure_project_not_archived(project, action="upload task attachments")
    if actor.role != UserRole.ADMIN and task.assignee_id != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin or the assigned employee can upload attachments to this task",
        )
    return await _save_attachment(db, actor, project_id=project.id, task_id=task.id, file=file)


async def upload_issue_attachment(
    db: AsyncSession,
    actor: Employee,
    issue_id: uuid.UUID,
    file: UploadFile,
) -> AttachmentResponse:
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
    ensure_project_not_archived(project, action="upload issue attachments")
    return await _save_attachment(
        db,
        actor,
        project_id=project.id,
        task_id=None,
        issue_id=issue.id,
        file=file,
    )


async def _save_attachment(
    db: AsyncSession,
    actor: Employee,
    *,
    project_id: uuid.UUID,
    task_id: uuid.UUID | None,
    issue_id: uuid.UUID | None = None,
    file: UploadFile,
) -> AttachmentResponse:
    content, mime_type, ext, _is_image, display_name = await _read_validated_upload(file)
    storage_key = f"{project_id}/{uuid.uuid4().hex}{ext}"
    file_path = _resolve_storage_path(storage_key)
    file_path.parent.mkdir(parents=True, exist_ok=True)
    file_path.write_bytes(content)

    attachment = Attachment(
        project_id=project_id,
        task_id=task_id,
        issue_id=issue_id,
        uploaded_by=actor.id,
        original_filename=display_name,
        storage_key=storage_key,
        mime_type=mime_type,
        file_size=len(content),
    )
    db.add(attachment)
    await db.flush()

    record_activity(
        db,
        actor_id=actor.id,
        project_id=project_id,
        task_id=task_id,
        issue_id=issue_id,
        action="attachment.uploaded",
        details={
            "attachment_id": str(attachment.id),
            "filename": display_name,
            "mime_type": mime_type,
            "file_size": len(content),
        },
    )

    try:
        await db.commit()
    except Exception:
        file_path.unlink(missing_ok=True)
        raise

    await invalidate("dashboard:summary")
    await db.refresh(attachment)
    return _to_response(attachment, actor.name)


async def list_project_attachments(
    db: AsyncSession,
    user: Employee,
    project_id: uuid.UUID,
) -> AttachmentListResponse:
    await ensure_project_access(db, user, project_id)
    rows = (
        await db.execute(
            select(Attachment, Employee.name.label("uploader_name"))
            .join(Employee, Employee.id == Attachment.uploaded_by)
            .where(Attachment.project_id == project_id)
            .order_by(Attachment.created_at.desc(), Attachment.id)
        )
    ).all()
    items = [_to_response(att, uploader_name) for att, uploader_name in rows]
    return AttachmentListResponse(items=items, total=len(items))


async def list_task_attachments(
    db: AsyncSession,
    user: Employee,
    task_id: uuid.UUID,
) -> AttachmentListResponse:
    task = (
        await db.execute(select(Task).where(Task.id == task_id))
    ).scalar_one_or_none()
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )
    await ensure_project_access(db, user, task.project_id)
    rows = (
        await db.execute(
            select(Attachment, Employee.name.label("uploader_name"))
            .join(Employee, Employee.id == Attachment.uploaded_by)
            .where(Attachment.task_id == task_id)
            .order_by(Attachment.created_at.desc(), Attachment.id)
        )
    ).all()
    items = [_to_response(att, uploader_name) for att, uploader_name in rows]
    return AttachmentListResponse(items=items, total=len(items))


async def list_issue_attachments(
    db: AsyncSession,
    user: Employee,
    issue_id: uuid.UUID,
) -> AttachmentListResponse:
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
            select(Attachment, Employee.name.label("uploader_name"))
            .join(Employee, Employee.id == Attachment.uploaded_by)
            .where(Attachment.issue_id == issue_id)
            .order_by(Attachment.created_at.desc(), Attachment.id)
        )
    ).all()
    items = [_to_response(att, uploader_name) for att, uploader_name in rows]
    return AttachmentListResponse(items=items, total=len(items))


async def get_attachment_for_download(
    db: AsyncSession,
    user: Employee,
    attachment_id: uuid.UUID,
) -> tuple[Attachment, Path]:
    attachment = (
        await db.execute(select(Attachment).where(Attachment.id == attachment_id))
    ).scalar_one_or_none()
    if attachment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attachment not found",
        )
    await ensure_project_access(db, user, attachment.project_id)

    file_path = _resolve_storage_path(attachment.storage_key)
    if not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored file not found on server",
        )
    return attachment, file_path


async def delete_attachment(
    db: AsyncSession,
    actor: Employee,
    attachment_id: uuid.UUID,
) -> None:
    found = (
        await db.execute(
            select(Attachment, Project)
            .join(Project, Project.id == Attachment.project_id)
            .where(Attachment.id == attachment_id)
        )
    ).one_or_none()
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attachment not found",
        )
    attachment, project = found
    await ensure_project_access(db, actor, project.id)
    ensure_project_not_archived(project, action="delete attachments")

    if actor.role != UserRole.ADMIN and attachment.uploaded_by != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin or the uploader can delete this attachment",
        )

    file_path = _resolve_storage_path(attachment.storage_key)
    record_activity(
        db,
        actor_id=actor.id,
        project_id=attachment.project_id,
        task_id=attachment.task_id,
        issue_id=attachment.issue_id,
        action="attachment.deleted",
        details={"filename": attachment.original_filename},
    )
    await db.delete(attachment)
    await db.commit()
    await invalidate("dashboard:summary")
    file_path.unlink(missing_ok=True)
