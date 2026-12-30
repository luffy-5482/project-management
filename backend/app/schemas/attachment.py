import uuid
from datetime import datetime

from pydantic import BaseModel


class AttachmentResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    task_id: uuid.UUID | None = None
    issue_id: uuid.UUID | None = None
    uploaded_by: uuid.UUID
    uploader_name: str
    original_filename: str
    mime_type: str
    file_size: int
    is_image: bool
    created_at: datetime


class AttachmentListResponse(BaseModel):
    items: list[AttachmentResponse]
    total: int
