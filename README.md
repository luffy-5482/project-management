# ProjectFlow — Project Management Platform

Full-stack project and task management workspace built with **FastAPI**, **SQLAlchemy 2 (async)**, **PostgreSQL 17**, **Redis 7**, **Alembic**, and **React 19 + Vite (TypeScript + Tailwind CSS)**.

> Looking for Redis controls, manual API examples, or `autocannon` load testing? See [TESTING_GUIDE.md](TESTING_GUIDE.md).

## Repository Layout

```text
.
├── schema.sql                # Unchanged PostgreSQL baseline schema
├── database.py               # Unchanged async SQLAlchemy session module
├── cache.py                  # Unchanged async Redis cache & rate-limit module
├── docker-compose.yml        # postgres:17, redis:7, backend, frontend
├── .env.example              # Environment configuration template
├── TESTING_GUIDE.md          # Manual QA, Redis, API curl/PS, and autocannon guide
├── backend/
│   ├── alembic/              # Baseline migration executes schema.sql verbatim
│   ├── app/
│   │   ├── core/             # config, security, deps, seed, database.py, cache.py
│   │   ├── models/           # SQLAlchemy ORM models matching schema.sql
│   │   ├── schemas/          # Pydantic request/response schemas
│   │   ├── services/         # Business logic, commits, cache invalidation, SMTP
│   │   ├── routers/          # Thin HTTP layer (FastAPI routers)
│   │   └── main.py           # FastAPI app, CORS, lifespan, /api/health
│   ├── tests/                # Pytest async integration suite
│   ├── Dockerfile
│   └── requirements*.txt
└── frontend/
    ├── src/
    │   ├── pages/            # Login, Dashboard, Projects, ProjectDetail, Team, Member, Profile
    │   ├── components/       # Reusable UI components and Recharts charts
    │   ├── lib/              # Typed API client, auth context, formatters
    │   ├── App.tsx           # Single React Router route table
    │   └── main.tsx          # App entry point
    ├── nginx.conf            # SPA serving with fallback to index.html
    └── Dockerfile
```

## Prerequisites

- **Docker Engine + Docker Compose v2** (`docker compose version`)
  - On **Ubuntu/Debian**, avoid `snap install docker`. Install Docker CE + `docker-compose-plugin` from the official Docker APT repo, then add your user to the `docker` group:
    ```bash
    sudo apt update && sudo apt install -y ca-certificates curl
    sudo install -m 0755 -d /etc/apt/keyrings
    sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    sudo chmod a+r /etc/apt/keyrings/docker.asc
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
    sudo apt update && sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    sudo usermod -aG docker "$USER"
    newgrp docker
    ```
- **Node.js 20+** (only needed for local frontend dev/builds outside Docker)
- **Python 3.12** (only needed for local backend dev/IDE autocomplete outside Docker)

## Quick Start (Local Docker Compose)

1. Copy the environment template (root `.env` only — do **not** put a duplicate in `backend/.env`):
   ```bash
   cp .env.example .env
   ```
   Generate a strong `JWT_SECRET`:
   ```bash
   openssl rand -hex 32
   ```
   Edit `.env` to set `POSTGRES_PASSWORD`, `JWT_SECRET`, and `SEED_ADMIN_PASSWORD`.
2. Build and start the full stack:
   ```bash
   docker compose up --build -d --wait
   ```
   On startup, the backend automatically:
   - runs `alembic upgrade head` (executes `schema.sql` verbatim as the only table creator)
   - runs `python -m app.core.seed` (idempotently creates the initial admin user if it does not already exist)
   - starts Uvicorn on `http://localhost:8000`
3. Open the app:
   - **Frontend**: `http://localhost:3000`
   - **API docs (OpenAPI / Swagger)**: `http://localhost:8000/docs`
   - **Healthcheck**: `http://localhost:8000/api/health`

### Default Credentials (if you didn't customize `.env`)
| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| **Admin** | `admin@example.com` | `ChangeMeAdmin!123` | Created automatically by `seed.py` on first boot |
| **Member** | *None seeded* | *Generated on onboarding* | Create via **Team → Onboard employee** |

> If `SMTP_ENABLED=false` (default), onboarding displays a one-time temporary password in the UI modal. With `SMTP_ENABLED=true`, it is emailed instead and never returned in the API response.

## Deploying to a Linux / Company Server

```bash
git clone https://github.com/luffy-5482/project-management.git
cd project-management
cp .env.example .env
nano .env
```

**Important `.env` changes for a remote server** (replace `<SERVER_IP>` with the output of `hostname -I` or your domain):
```env
POSTGRES_PASSWORD=<strong-random-password>
JWT_SECRET=<output-of-openssl-rand-hex-32>
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=<strong-admin-password>

# Baked into the React bundle at build time — MUST use the IP/domain users open!
VITE_API_URL=http://<SERVER_IP>:8000
CORS_ORIGINS=http://<SERVER_IP>:3000
```

Then build and start (**do not** use `docker compose restart` after editing `.env` — it does not reload `.env` or rebuild the Vite bundle):
```bash
docker compose up --build -d --wait
```

Verify:
```bash
docker compose ps
curl http://localhost:8000/api/health
```
If UFW firewall is enabled, open only the app ports (keep `5432` and `6379` closed externally):
```bash
sudo ufw allow 3000/tcp
sudo ufw allow 8000/tcp
```

### Troubleshooting Common Issues
- **`Unable to reach the server` on login**: Check that `VITE_API_URL` and `CORS_ORIGINS` use `<SERVER_IP>` (not `localhost`), then run `docker compose up --build -d --force-recreate backend frontend`. Verify the built bundle contains the IP:
  ```bash
  docker compose exec frontend grep -ro "http://<SERVER_IP>:8000" /usr/share/nginx/html/assets/
  ```
- **`InvalidPasswordError: password authentication failed for user "appuser"`**: PostgreSQL only applies `POSTGRES_PASSWORD` the first time an empty volume is initialized. Either reset the local volume (`docker compose down -v && docker compose up -d --wait` — wipes local DB data) or update the password inside the running container:
  ```bash
  docker compose exec postgres psql -U appuser -d project_management -c "ALTER USER appuser WITH PASSWORD '<new-password>';"
  docker compose up -d --wait
  ```
- **Hidden `.env` not visible with `ls`**: Dotfiles are hidden on Linux; use `ls -la`.
- **Changed `SEED_ADMIN_PASSWORD` didn't take effect**: `seed.py` skips existing emails — log in with the original password and update it in **My Profile**.

## Testing & Verification

### Backend (`pytest`) — Use an Isolated Test Database!
> ⚠️ **Do not** run `pytest` against your main `project_management` database — `tests/conftest.py` runs `TRUNCATE ... CASCADE` between tests.

```bash
# 1. Create a temporary test database
docker compose exec -T postgres psql -U appuser -d postgres \
  -c "DROP DATABASE IF EXISTS project_management_test;" \
  -c "CREATE DATABASE project_management_test;"

# 2. Apply schema.sql via Alembic and run pytest
docker compose run --rm --no-deps \
  -e DATABASE_URL=postgresql+asyncpg://appuser:<POSTGRES_PASSWORD>@postgres:5432/project_management_test \
  backend sh -c "alembic upgrade head && pytest -v"

# 3. Drop the temporary test database
docker compose exec -T postgres psql -U appuser -d postgres \
  -c "DROP DATABASE IF EXISTS project_management_test;"
```
*(Replace `<POSTGRES_PASSWORD>` with your `.env` password, or `change-me-strong-db-password` if using defaults.)*

### Frontend (Typecheck & Build)
```bash
cd frontend
npm install
npm run typecheck
npm run build
```

For Redis inspection/fail-open testing, manual API calls, and `autocannon` load testing, see [TESTING_GUIDE.md](TESTING_GUIDE.md).

## Optional Local Backend Setup (Python 3.12 `.venv` for IDE Support)

Docker already installs all backend packages inside `python:3.12-slim`. If you also want local IDE autocomplete on Windows:
```powershell
winget install --id Python.Python.3.12 -e   # close & reopen PowerShell afterward
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-dev.txt
```
Select `backend\.venv\Scripts\python.exe` in VS Code (`Ctrl+Shift+P` → **Python: Select Interpreter**).

## API Endpoints

| Group | Method | Endpoint | Access | Notes |
| --- | --- | --- | --- | --- |
| Health | `GET` | `/api/health` | Public | DB status (`503` if down) and Redis status (`degraded` if down) |
| Auth | `POST` | `/api/auth/login` | Public | Rate-limited via Redis, returns JWT + public user |
| Auth | `POST` | `/api/auth/change-password` | Any Auth | Verifies current password before updating |
| Users | `GET` | `/api/users/me` | Any Auth | Current user profile |
| Users | `PATCH` | `/api/users/me` | Any Auth | Updates `name`, `job_title`, `bio`, `avatar_url` only |
| Users | `GET` | `/api/users` | Any Auth | Lists employees |
| Users | `GET` | `/api/users/{id}` | Any Auth | Public profile + assigned task summary |
| Admin | `POST` | `/api/admin/employees` | Admin | Onboards employee + background welcome email |
| Admin | `PATCH` | `/api/admin/employees/{id}/status` | Admin | Activates / deactivates employee (no self-deactivation) |
| Projects | `GET` | `/api/projects` | Any Auth | Redis-cached list with SQL `LEFT JOIN` completion bars |
| Projects | `GET` | `/api/projects/{id}` | Any Auth | Redis-cached detail with completion bar |
| Projects | `POST` | `/api/projects` | Admin | Creates project + audit log + cache invalidation |
| Projects | `PATCH` | `/api/projects/{id}` | Admin | Updates project + audit log + cache invalidation |
| Projects | `DELETE` | `/api/projects/{id}` | Admin | Deletes project (cascades tasks) + cache invalidation |
| Tasks | `GET` | `/api/projects/{project_id}/tasks` | Any Auth | Filter (`status`, `assignee_id`, `priority`), search (`q`), sort (`created_at`, `priority` CASE order) |
| Tasks | `GET` | `/api/tasks/{id}` | Any Auth | Single task details |
| Tasks | `POST` | `/api/projects/{project_id}/tasks` | Admin | Creates task + audit log + SMTP email |
| Tasks | `PATCH` | `/api/tasks/{id}` | Admin / Assignee | Members can update assigned task details/status but cannot reassign |
| Tasks | `DELETE` | `/api/tasks/{id}` | Admin | Deletes task + audit log + cache invalidation |
| Dashboard | `GET` | `/api/dashboard` | Any Auth | Redis-cached KPIs, status counts, workload, progress, 14-day activity chart |

## Design Choices & Assumptions

1. **Specification Source**: `spec.md` was not present in the repository root; the implementation follows `../backend_breifing.txt`, `schema.sql`, `database.py`, and `cache.py`.
2. **Unchanged Core Files**: `schema.sql`, `database.py`, and `cache.py` are kept completely unchanged at the repository root and copied verbatim into `backend/alembic/schema.sql`, `backend/app/core/database.py`, and `backend/app/core/cache.py` so both standalone `backend/` Docker builds and local development use identical code (verified via SHA-256).
3. **Alembic Baseline Execution**: `backend/alembic/env.py` runs migrations in `AUTOCOMMIT` mode with `transactional_ddl=False` so `schema.sql` (which includes its own `BEGIN; ... COMMIT;`) executes byte-for-byte unchanged as a single atomic transaction.
4. **Password Handling**:
   - `bcrypt` runs directly inside Starlette's threadpool (`run_in_threadpool`).
   - Password hashes are never included in any API response schema or log.
   - During onboarding, `temporary_password` is returned in the `201` JSON response **only when `SMTP_ENABLED=false`** so admins can share initial credentials in local development without logging passwords. When `SMTP_ENABLED=true`, the password is only emailed and the field is `null`.
5. **Deactivated Users**: Returning `403 Forbidden` both on login (when password matches a deactivated account) and on protected routes when an existing JWT belongs to a deactivated user.
6. **Task Reassignment Guard**: Assigned members may update their task's `title`, `description`, `status`, and `priority`, while changing `assignee_id` is strictly restricted to admins (`403 Forbidden`).
7. **Redis Degradation**: All cache reads/writes/invalidations and login rate limits fail open gracefully on `RedisError`, logging warnings and falling through to PostgreSQL. `/api/health` reports `"redis": "degraded"` while keeping HTTP `200` as long as PostgreSQL is reachable.
8. **Frontend Framework & Fonts**: Uses plain React 19 + Vite + React Router (served via `nginx:alpine`) instead of Next.js for simplicity and readability, and uses the system UI font stack so Docker/offline builds never fail on external font fetches.
9. **Auth Token Storage**: The frontend stores the JWT in `localStorage` for simplicity across separate API/frontend origins (`localhost:3000` -> `localhost:8000`). For hardened production deployments behind a shared domain, migrating to `HttpOnly; Secure; SameSite=Lax` cookies is recommended.
10. **Extra Auth Endpoint**: Added `POST /api/auth/change-password` so onboarded users can replace their temporary password from the Profile page.
11. **RBAC View Isolation (`project_members`)**:
    - Admins can view and manage all projects, tasks, issues, attachments, and org-wide dashboard stats.
    - Members can **only** view projects they belong to (explicitly added via `POST /api/projects/{id}/members` or auto-added when assigned a task or issue). Direct access to non-member projects, tasks, Kanban moves, attachments, or issues returns `403 Forbidden`.
    - Member dashboards and teammate profiles (`GET /api/users/{id}`) are strictly scoped to projects the viewer can access.
    - Redis cache fields are scoped per user for `projects:list` and `dashboard:summary`, and `GET /api/projects/{id}` checks project access *before* reading Redis.
12. **Project Archive & Restore Policy**:
    - Archiving is soft (`is_archived`, `archived_at`, `archived_by`) and hides the project from the default `GET /api/projects` listing (visible under `GET /api/projects?archived=true`).
    - **Existing tasks policy while archived**: Existing tasks, issues, and attachments remain **read-only** (view & download allowed for authorized users). Creating new tasks, editing/moving/deleting tasks, raising/updating/commenting on issues, and uploading/deleting attachments return `400 Bad Request` until the project is restored.
13. **Attachments Storage & Validation**:
    - Uploaded file bytes are validated strictly by **magic bytes** (`PNG`, `JPEG`, `GIF`, `WebP`, `PDF`) and size limit (`UPLOAD_MAX_BYTES`, default `10 MB`) — filename extensions and browser-provided `Content-Type` headers are never trusted.
    - Files are stored on disk under `UPLOAD_DIR` (Docker volume `uploads_data`) using UUID storage keys with path-traversal guards and served with `X-Content-Type-Options: nosniff`.
14. **Notifications**:
    - Strictly private per user (`GET /api/notifications`, `PATCH /api/notifications/{id}/read` returns `403` for another user's notification).
    - Triggered automatically for task assignment/reassignment, task status changes, issue raised/assigned/reopened/status changed, and `@name` / `@email` mentions in issue comments.
15. **Kanban Board Ordering**:
    - Tasks store a persistent `position` integer per `(project_id, status)` column. `PATCH /api/tasks/{id}/move` re-sequences columns atomically inside PostgreSQL while enforcing admin/assignee permissions and blocking moves in archived projects.
