import uuid
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.employee import Employee
from app.schemas.attachment import AttachmentListResponse, AttachmentResponse
from app.services import attachment_service

router = APIRouter(prefix="/api", tags=["attachments"])


@router.get("/projects/{project_id}/attachments", response_model=AttachmentListResponse)
async def list_project_attachments(
    project_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AttachmentListResponse:
    return await attachment_service.list_project_attachments(db, current_user, project_id)


@router.post(
    "/projects/{project_id}/attachments",
    response_model=AttachmentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_project_attachment(
    project_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AttachmentResponse:
    return await attachment_service.upload_project_attachment(
        db, current_user, project_id, file
    )


@router.get("/tasks/{task_id}/attachments", response_model=AttachmentListResponse)
async def list_task_attachments(
    task_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AttachmentListResponse:
    return await attachment_service.list_task_attachments(db, current_user, task_id)


@router.post(
    "/tasks/{task_id}/attachments",
    response_model=AttachmentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_task_attachment(
    task_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AttachmentResponse:
    return await attachment_service.upload_task_attachment(
        db, current_user, task_id, file
    )


@router.get("/issues/{issue_id}/attachments", response_model=AttachmentListResponse)
async def list_issue_attachments(
    issue_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AttachmentListResponse:
    return await attachment_service.list_issue_attachments(db, current_user, issue_id)


@router.post(
    "/issues/{issue_id}/attachments",
    response_model=AttachmentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_issue_attachment(
    issue_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AttachmentResponse:
    return await attachment_service.upload_issue_attachment(
        db, current_user, issue_id, file
    )


@router.get("/attachments/{attachment_id}/download")
async def download_attachment(
    attachment_id: uuid.UUID,
    inline: bool = Query(False),
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    attachment, file_path = await attachment_service.get_attachment_for_download(
        db, current_user, attachment_id
    )
    disposition = "inline" if inline else "attachment"
    encoded_name = quote(attachment.original_filename)
    return FileResponse(
        path=str(file_path),
        media_type=attachment.mime_type,
        headers={
            "Content-Disposition": f"{disposition}; filename*=UTF-8''{encoded_name}",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/attachments/{attachment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_attachment(
    attachment_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await attachment_service.delete_attachment(db, current_user, attachment_id)
