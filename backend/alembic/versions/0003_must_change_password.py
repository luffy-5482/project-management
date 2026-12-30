"""Add must_change_password flag to employees for first-login password reset.

Revision ID: 0003_must_change_password
Revises: 0002_collaboration_and_rbac
Create Date: 2026-12-30
"""
from collections.abc import Sequence

from alembic import op
from sqlalchemy.util import await_only

revision: str = "0003_must_change_password"
down_revision: str | None = "0002_collaboration_and_rbac"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _exec_script(sql: str) -> None:
    bind = op.get_bind()
    raw_connection = bind.connection.driver_connection
    if raw_connection is not None and hasattr(raw_connection, "execute"):
        await_only(raw_connection.execute(sql))
    else:
        bind.exec_driver_sql(sql)


def upgrade() -> None:
    _exec_script(
        """
        BEGIN;
        ALTER TABLE employees
            ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;
        COMMIT;
        """
    )


def downgrade() -> None:
    _exec_script(
        """
        BEGIN;
        ALTER TABLE employees
            DROP COLUMN IF EXISTS must_change_password;
        COMMIT;
        """
    )
