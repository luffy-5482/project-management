import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user, require_role
from app.models.base import UserRole
from app.models.employee import Employee
from app.schemas.employee import (
    EmployeeDetailResponse,
    EmployeeListResponse,
    EmployeeOnboardRequest,
    EmployeeOnboardResponse,
    EmployeeProfileUpdate,
    EmployeePublic,
    EmployeeStatusUpdate,
)
from app.services import email_service, employee_service

users_router = APIRouter(prefix="/api/users", tags=["users"])
admin_router = APIRouter(prefix="/api/admin", tags=["admin"])


@users_router.get("/me", response_model=EmployeePublic)
async def get_me(
    current_user: Employee = Depends(get_current_user),
) -> EmployeePublic:
    return EmployeePublic.model_validate(current_user)


@users_router.patch("/me", response_model=EmployeePublic)
async def update_me(
    payload: EmployeeProfileUpdate,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EmployeePublic:
    return await employee_service.update_own_profile(db, current_user, payload)


@users_router.post("/me/avatar", response_model=EmployeePublic)
async def upload_my_avatar(
    file: UploadFile = File(...),
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EmployeePublic:
    return await employee_service.upload_own_avatar(db, current_user, file)


@users_router.delete("/me/avatar", response_model=EmployeePublic)
async def delete_my_avatar(
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EmployeePublic:
    return await employee_service.delete_own_avatar(db, current_user)


@users_router.get("/{employee_id}/avatar")
async def get_employee_avatar(
    employee_id: uuid.UUID,
) -> FileResponse:
    file_path, mime_type = employee_service.get_employee_avatar_file(employee_id)
    return FileResponse(
        path=str(file_path),
        media_type=mime_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "public, max-age=3600",
        },
    )


@users_router.get("", response_model=EmployeeListResponse)
async def list_users(
    include_inactive: bool = Query(True),
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EmployeeListResponse:
    return await employee_service.list_employees(
        db,
        include_inactive=include_inactive,
        limit=limit,
        offset=offset,
    )


@users_router.get("/{employee_id}", response_model=EmployeeDetailResponse)
async def get_user_profile(
    employee_id: uuid.UUID,
    current_user: Employee = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EmployeeDetailResponse:
    return await employee_service.get_employee_detail(db, current_user, employee_id)


@admin_router.post(
    "/employees",
    response_model=EmployeeOnboardResponse,
    status_code=status.HTTP_201_CREATED,
)
async def onboard_employee(
    payload: EmployeeOnboardRequest,
    background_tasks: BackgroundTasks,
    admin_user: Employee = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> EmployeeOnboardResponse:
    response, temp_password = await employee_service.onboard_employee(
        db, admin_user, payload
    )
    background_tasks.add_task(
        email_service.send_welcome_email,
        response.employee.email,
        response.employee.name,
        temp_password,
    )
    return response


@admin_router.patch(
    "/employees/{employee_id}/status",
    response_model=EmployeePublic,
)
async def update_employee_status(
    employee_id: uuid.UUID,
    payload: EmployeeStatusUpdate,
    admin_user: Employee = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> EmployeePublic:
    return await employee_service.update_employee_status(
        db, admin_user, employee_id, payload
    )
