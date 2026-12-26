"""Idempotent initial admin bootstrap script.

Reads SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_ADMIN_NAME, SEED_ADMIN_TITLE
from environment variables. Never creates tables and never logs passwords.
"""
import asyncio
import logging

from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.database import SessionLocal, engine
from app.core.security import hash_password
from app.models.base import UserRole
from app.models.employee import Employee

logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)


async def seed_admin() -> None:
    settings = get_settings()
    email = settings.seed_admin_email.strip().lower()
    password = settings.seed_admin_password

    if not email or not password:
        log.info("SEED_ADMIN_EMAIL or SEED_ADMIN_PASSWORD not set; skipping admin seed.")
        return

    try:
        async with SessionLocal() as db:
            existing = await db.execute(
                select(Employee).where(func.lower(Employee.email) == email)
            )
            if existing.scalar_one_or_none() is not None:
                log.info("Admin account already exists for %s; skipping.", email)
                return

            hashed = await hash_password(password)
            admin = Employee(
                email=email,
                hashed_password=hashed,
                role=UserRole.ADMIN,
                name=settings.seed_admin_name.strip() or "Team Lead Admin",
                job_title=settings.seed_admin_title.strip() or "Engineering Manager",
                is_active=True,
            )
            db.add(admin)
            await db.commit()
            log.info("Created initial admin account: %s", email)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(seed_admin())
