from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import too_many_attempts
from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    hash_password,
    verify_dummy_password,
    verify_password,
)
from app.models.employee import Employee
from app.schemas.auth import ChangePasswordRequest, LoginRequest, TokenResponse
from app.schemas.employee import EmployeePublic


async def login(
    db: AsyncSession,
    payload: LoginRequest,
    client_ip: str,
) -> TokenResponse:
    settings = get_settings()
    normalized_email = payload.email.strip().lower()
    rate_key = f"ratelimit:login:{client_ip}:{normalized_email}"

    if await too_many_attempts(
        rate_key,
        limit=settings.login_rate_limit,
        window=settings.login_rate_window_seconds,
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Please try again later.",
        )

    result = await db.execute(
        select(Employee).where(func.lower(Employee.email) == normalized_email)
    )
    user = result.scalar_one_or_none()

    if user is None:
        await verify_dummy_password(payload.password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    password_ok = await verify_password(payload.password, user.hashed_password)
    if not password_ok:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated",
        )

    token, expires_in = create_access_token(user.id, user.role.value)
    return TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=EmployeePublic.model_validate(user),
    )


async def change_password(
    db: AsyncSession,
    current_user: Employee,
    payload: ChangePasswordRequest,
) -> None:
    password_ok = await verify_password(
        payload.current_password, current_user.hashed_password
    )
    if not password_ok:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )

    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password",
        )

    current_user.hashed_password = await hash_password(payload.new_password)
    current_user.must_change_password = False
    await db.commit()
