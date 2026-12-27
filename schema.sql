-- PostgreSQL 13+. Run once on an empty database.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TYPE user_role     AS ENUM ('admin', 'member');
CREATE TYPE task_status   AS ENUM ('todo', 'in_progress', 'in_review', 'completed');
CREATE TYPE task_priority AS ENUM ('low', 'medium', 'high', 'critical');

CREATE TABLE employees (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email           varchar(254) NOT NULL,
    hashed_password varchar(72)  NOT NULL,
    role            user_role    NOT NULL DEFAULT 'member',
    name            varchar(120) NOT NULL CHECK (btrim(name) <> ''),
    job_title       varchar(120),
    bio             text CHECK (length(bio) <= 2000),
    avatar_url      varchar(2048),
    is_active       boolean     NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX employees_email_uq ON employees (lower(email));

CREATE TABLE projects (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name        varchar(200) NOT NULL CHECK (btrim(name) <> ''),
    description text CHECK (length(description) <= 10000),
    created_by  uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON projects (created_at DESC, id);
CREATE INDEX ON projects (created_by);

CREATE TABLE tasks (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id  uuid NOT NULL REFERENCES projects(id)  ON DELETE CASCADE,
    assignee_id uuid          REFERENCES employees(id) ON DELETE RESTRICT,
    created_by  uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
    title       varchar(200) NOT NULL CHECK (btrim(title) <> ''),
    description text CHECK (length(description) <= 10000),
    status      task_status   NOT NULL DEFAULT 'todo',
    priority    task_priority NOT NULL DEFAULT 'medium',
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON tasks (project_id, status);
CREATE INDEX ON tasks (project_id, created_at DESC, id);
CREATE INDEX ON tasks (project_id, priority DESC, id);
CREATE INDEX ON tasks (assignee_id, status);
CREATE INDEX ON tasks (created_by);
CREATE INDEX ON tasks USING gin (title gin_trgm_ops);
CREATE INDEX ON tasks USING gin (description gin_trgm_ops);

CREATE TABLE activity_logs (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id   uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
    project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
    task_id    uuid REFERENCES tasks(id)    ON DELETE SET NULL,
    action     varchar(50) NOT NULL,
    details    jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON activity_logs (created_at);
CREATE INDEX ON activity_logs (actor_id);
CREATE INDEX ON activity_logs (project_id);
CREATE INDEX ON activity_logs (task_id);

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END $$;

CREATE TRIGGER employees_updated BEFORE UPDATE ON employees FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER projects_updated  BEFORE UPDATE ON projects  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER tasks_updated     BEFORE UPDATE ON tasks     FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
