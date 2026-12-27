# ProjectFlow — Project Management Platform

Full-stack project and task management workspace built with **FastAPI**, **SQLAlchemy 2 (async)**, **PostgreSQL 17**, **Redis 7**, **Alembic**, and **React 19 + Vite (TypeScript + Tailwind CSS)**.

## Repository Layout

```text
.
├── schema.sql                # Unchanged PostgreSQL baseline schema
├── database.py               # Unchanged async SQLAlchemy session module
├── cache.py                  # Unchanged async Redis cache & rate-limit module
├── docker-compose.yml        # postgres:17, redis:7, backend, frontend
├── .env.example              # Environment configuration template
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

## Quick Start (Docker Compose)

1. Copy the environment template and set strong secrets:
   ```bash
   cp .env.example .env
   ```
   Generate a real `JWT_SECRET`, e.g.:
   ```bash
   openssl rand -hex 32
   ```
2. Start the full stack:
   ```bash
   docker compose up --build
   ```
   On startup, the backend automatically:
   - runs `alembic upgrade head` (which executes `schema.sql` verbatim as the only table creator)
   - runs `python -m app.core.seed` (idempotently creates the initial admin user if `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` are set)
   - starts Uvicorn on `http://localhost:8000`
3. Open the app:
   - Frontend: `http://localhost:3000`
   - API docs (OpenAPI): `http://localhost:8000/docs`
   - Healthcheck: `http://localhost:8000/api/health`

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

## Testing & Verification

### Backend (`pytest`)
Inside the running Docker Compose stack:
```bash
docker compose exec backend pytest -v
```

### Frontend (Typecheck & Build)
```bash
cd frontend
npm install
npm run typecheck
npm run build
```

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
