"""Baseline schema loaded verbatim from schema.sql.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-26
"""
from collections.abc import Sequence
from pathlib import Path

from alembic import op
from sqlalchemy.util import await_only

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _load_schema_sql() -> str:
    alembic_dir = Path(__file__).resolve().parents[1]
    repo_root = alembic_dir.parents[1]
    candidates = [
        repo_root / "schema.sql",
        alembic_dir / "schema.sql",
    ]
    for path in candidates:
        if path.is_file():
            return path.read_text(encoding="utf-8")
    raise FileNotFoundError(
        f"schema.sql not found in any expected location: {candidates}"
    )


def _exec_script(sql: str) -> None:
    bind = op.get_bind()
    raw_connection = bind.connection.driver_connection
    # asyncpg rejects multi-statement scripts via SQLAlchemy's prepared-statement
    # exec_driver_sql(). Calling driver_connection.execute() directly uses the
    # PostgreSQL simple query protocol so schema.sql runs verbatim with BEGIN/COMMIT.
    if raw_connection is not None and hasattr(raw_connection, "execute"):
        await_only(raw_connection.execute(sql))
    else:
        bind.exec_driver_sql(sql)


def upgrade() -> None:
    _exec_script(_load_schema_sql())


def downgrade() -> None:
    _exec_script(
        """
        BEGIN;
        DROP TRIGGER IF EXISTS tasks_updated ON tasks;
        DROP TRIGGER IF EXISTS projects_updated ON projects;
        DROP TRIGGER IF EXISTS employees_updated ON employees;
        DROP FUNCTION IF EXISTS set_updated_at();
        DROP TABLE IF EXISTS activity_logs;
        DROP TABLE IF EXISTS tasks;
        DROP TABLE IF EXISTS projects;
        DROP TABLE IF EXISTS employees;
        DROP TYPE IF EXISTS task_priority;
        DROP TYPE IF EXISTS task_status;
        DROP TYPE IF EXISTS user_role;
        COMMIT;
        """
    )
