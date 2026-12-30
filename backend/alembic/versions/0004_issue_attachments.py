"""Add optional issue_id foreign key to attachments table.

Revision ID: 0004_issue_attachments
Revises: 0003_must_change_password
Create Date: 2026-12-30
"""
from collections.abc import Sequence

from alembic import op
from sqlalchemy.util import await_only

revision: str = "0004_issue_attachments"
down_revision: str | None = "0003_must_change_password"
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
        ALTER TABLE attachments
            ADD COLUMN issue_id uuid REFERENCES issues(id) ON DELETE CASCADE;
        CREATE INDEX idx_attachments_issue_id ON attachments(issue_id);
        COMMIT;
        """
    )


def downgrade() -> None:
    _exec_script(
        """
        BEGIN;
        DROP INDEX IF EXISTS idx_attachments_issue_id;
        ALTER TABLE attachments
            DROP COLUMN IF EXISTS issue_id;
        COMMIT;
        """
    )
