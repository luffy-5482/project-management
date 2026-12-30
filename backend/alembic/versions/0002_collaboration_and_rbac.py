"""Add RBAC project_members, archive columns, Kanban position, attachments, issues, and notifications.

Revision ID: 0002_collaboration_and_rbac
Revises: 0001_initial_schema
Create Date: 2026-12-30
"""
from collections.abc import Sequence

from alembic import op
from sqlalchemy.util import await_only

revision: str = "0002_collaboration_and_rbac"
down_revision: str | None = "0001_initial_schema"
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

        -- 1. Project membership for strict RBAC view isolation
        CREATE TABLE project_members (
            project_id  uuid NOT NULL REFERENCES projects(id)  ON DELETE CASCADE,
            employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
            added_by    uuid          REFERENCES employees(id) ON DELETE SET NULL,
            added_at    timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (project_id, employee_id)
        );
        CREATE INDEX ON project_members (employee_id);

        -- Backfill existing project creators and task assignees as members
        INSERT INTO project_members (project_id, employee_id, added_by)
        SELECT id, created_by, created_by FROM projects
        ON CONFLICT DO NOTHING;

        INSERT INTO project_members (project_id, employee_id, added_by)
        SELECT DISTINCT project_id, assignee_id, created_by
        FROM tasks
        WHERE assignee_id IS NOT NULL
        ON CONFLICT DO NOTHING;

        -- 2. Project archive / restore fields
        ALTER TABLE projects
            ADD COLUMN is_archived boolean NOT NULL DEFAULT false,
            ADD COLUMN archived_at timestamptz,
            ADD COLUMN archived_by uuid REFERENCES employees(id) ON DELETE RESTRICT;
        CREATE INDEX ON projects (is_archived, created_at DESC, id);

        -- 3. Kanban board ordering on tasks
        ALTER TABLE tasks
            ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK (position >= 0);

        WITH ranked AS (
            SELECT id, (row_number() OVER (PARTITION BY project_id, status ORDER BY created_at, id) - 1)::integer AS pos
            FROM tasks
        )
        UPDATE tasks t
        SET position = ranked.pos
        FROM ranked
        WHERE t.id = ranked.id;

        CREATE INDEX ON tasks (project_id, status, position, id);

        -- 4. Issue management enums & tables
        CREATE TYPE issue_severity AS ENUM ('critical', 'high', 'medium', 'low');
        CREATE TYPE issue_status   AS ENUM ('open', 'in_progress', 'resolved', 'closed');

        CREATE TABLE issues (
            id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            project_id  uuid NOT NULL REFERENCES projects(id)  ON DELETE CASCADE,
            task_id     uuid          REFERENCES tasks(id)     ON DELETE SET NULL,
            reporter_id uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
            assignee_id uuid          REFERENCES employees(id) ON DELETE RESTRICT,
            title       varchar(200) NOT NULL CHECK (btrim(title) <> ''),
            description text CHECK (length(description) <= 10000),
            severity    issue_severity NOT NULL DEFAULT 'medium',
            status      issue_status   NOT NULL DEFAULT 'open',
            created_at  timestamptz NOT NULL DEFAULT now(),
            updated_at  timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX ON issues (project_id, status);
        CREATE INDEX ON issues (project_id, severity);
        CREATE INDEX ON issues (project_id, created_at DESC, id);
        CREATE INDEX ON issues (task_id);
        CREATE INDEX ON issues (assignee_id);
        CREATE INDEX ON issues (reporter_id);

        CREATE TABLE issue_comments (
            id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            issue_id   uuid NOT NULL REFERENCES issues(id)    ON DELETE CASCADE,
            author_id  uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
            body       text NOT NULL CHECK (btrim(body) <> '' AND length(body) <= 5000),
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX ON issue_comments (issue_id, created_at, id);

        CREATE TRIGGER issues_updated
            BEFORE UPDATE ON issues FOR EACH ROW EXECUTE FUNCTION set_updated_at();
        CREATE TRIGGER issue_comments_updated
            BEFORE UPDATE ON issue_comments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

        -- 5. Link activity_logs to issues for issue activity history
        ALTER TABLE activity_logs
            ADD COLUMN issue_id uuid REFERENCES issues(id) ON DELETE SET NULL;
        CREATE INDEX ON activity_logs (issue_id);

        -- 6. Project & task attachments (metadata only; files stored in object/disk storage)
        CREATE TABLE attachments (
            id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            project_id        uuid NOT NULL REFERENCES projects(id)  ON DELETE CASCADE,
            task_id           uuid          REFERENCES tasks(id)     ON DELETE CASCADE,
            uploaded_by       uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
            original_filename varchar(255) NOT NULL CHECK (btrim(original_filename) <> ''),
            storage_key       varchar(512) NOT NULL UNIQUE,
            mime_type         varchar(100) NOT NULL,
            file_size         bigint NOT NULL CHECK (file_size > 0),
            created_at        timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX ON attachments (project_id, created_at DESC);
        CREATE INDEX ON attachments (task_id, created_at DESC);

        -- 7. Per-user notifications
        CREATE TABLE notifications (
            id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            recipient_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
            actor_id     uuid          REFERENCES employees(id) ON DELETE SET NULL,
            project_id   uuid          REFERENCES projects(id)  ON DELETE CASCADE,
            task_id      uuid          REFERENCES tasks(id)     ON DELETE CASCADE,
            issue_id     uuid          REFERENCES issues(id)    ON DELETE CASCADE,
            type         varchar(50)  NOT NULL,
            title        varchar(200) NOT NULL,
            message      text         NOT NULL,
            is_read      boolean      NOT NULL DEFAULT false,
            read_at      timestamptz,
            created_at   timestamptz  NOT NULL DEFAULT now()
        );
        CREATE INDEX ON notifications (recipient_id, is_read, created_at DESC);
        CREATE INDEX ON notifications (recipient_id, created_at DESC);

        COMMIT;
        """
    )


def downgrade() -> None:
    _exec_script(
        """
        BEGIN;
        DROP TABLE IF EXISTS notifications;
        DROP TABLE IF EXISTS attachments;
        ALTER TABLE activity_logs DROP COLUMN IF EXISTS issue_id;
        DROP TRIGGER IF EXISTS issue_comments_updated ON issue_comments;
        DROP TRIGGER IF EXISTS issues_updated ON issues;
        DROP TABLE IF EXISTS issue_comments;
        DROP TABLE IF EXISTS issues;
        DROP TYPE IF EXISTS issue_status;
        DROP TYPE IF EXISTS issue_severity;
        DROP INDEX IF EXISTS tasks_project_id_status_position_id_idx;
        ALTER TABLE tasks DROP COLUMN IF EXISTS position;
        DROP INDEX IF EXISTS projects_is_archived_created_at_id_idx;
        ALTER TABLE projects
            DROP COLUMN IF EXISTS archived_by,
            DROP COLUMN IF EXISTS archived_at,
            DROP COLUMN IF EXISTS is_archived;
        DROP TABLE IF EXISTS project_members;
        COMMIT;
        """
    )
