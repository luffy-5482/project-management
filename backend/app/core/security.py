import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings

# Precomputed dummy hash used to equalize login timing for unknown emails.
_DUMMY_HASH = bcrypt.hashpw(b"timing-equalization-dummy-value", bcrypt.gensalt()).decode(
    "ascii"
)


def _hash_password_sync(password: str) -> str:
    pw_bytes = password.encode("utf-8")
    if len(pw_bytes) > 72:
        raise ValueError("Password exceeds 72 UTF-8 bytes maximum for bcrypt")
    return bcrypt.hashpw(pw_bytes, bcrypt.gensalt()).decode("ascii")


def _verify_password_sync(password: str, hashed_password: str) -> bool:
    pw_bytes = password.encode("utf-8")
    if len(pw_bytes) > 72:
        return False
    try:
        return bcrypt.checkpw(pw_bytes, hashed_password.encode("ascii"))
    except (ValueError, TypeError):
        return False


async def hash_password(password: str) -> str:
    return await run_in_threadpool(_hash_password_sync, password)


async def verify_password(password: str, hashed_password: str) -> bool:
    return await run_in_threadpool(_verify_password_sync, password, hashed_password)


async def verify_dummy_password(password: str) -> None:
    await run_in_threadpool(_verify_password_sync, password, _DUMMY_HASH)


def generate_temporary_password(length: int = 16) -> str:
    # Generates a URL-safe random password guaranteed to fit comfortably under 72 bytes.
    return secrets.token_urlsafe(length)[:24]


def create_access_token(subject: uuid.UUID | str, role: str) -> tuple[str, int]:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expires_delta = timedelta(minutes=settings.jwt_expire_minutes)
    exp = now + expires_delta
    payload: dict[str, Any] = {
        "sub": str(subject),
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token, int(expires_delta.total_seconds())
 

def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    return jwt.decode(
        token,
        settings.jwt_secret,
        algorithms=[settings.jwt_algorithm],
        options={"require": ["sub", "role", "exp"]},
    )
