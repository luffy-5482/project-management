# ProjectFlow — REST API Documentation

Complete reference for the ProjectFlow backend API built with **FastAPI**, **SQLAlchemy 2 (async)**, **PostgreSQL 17**, and **Redis 7**.

- **Base URL (local)**: `http://localhost:8000`
- **Base URL (server)**: `http://<SERVER_IP>:8000`
- **Interactive OpenAPI / Swagger UI**: `/docs`
- **ReDoc**: `/redoc`
- **OpenAPI JSON schema**: `/openapi.json`

---

## 1. Conventions & Security

### Authentication
All endpoints except `GET /api/health` and `POST /api/auth/login` require a signed JWT Bearer token:
```http
Authorization: Bearer <access_token>
```
- Algorithm: `HS256` (configurable via `JWT_ALGORITHM`).
- Default expiry: `60` minutes (`JWT_EXPIRE_MINUTES`).
- Claims: `sub` (employee UUID), `role` (`"admin"` or `"member"`), `iat`, `exp`.
- Every protected request loads the employee from PostgreSQL so **deactivation** (`is_active = false`) and role changes take effect immediately — even before a JWT expires.
- Password hashes (`hashed_password`) are **never** returned in any response or written to logs.

### Roles & Permissions (RBAC)
| Role | Capabilities |
| --- | --- |
| `admin` | Full access: onboard/activate/deactivate employees, create/update/delete projects, create/update/reassign/delete any task, view all data & dashboard. |
| `member` | View dashboard, projects, tasks, and team directory; edit own profile & change own password; update `title`, `description`, `status`, and `priority` on tasks **assigned to them** (cannot reassign `assignee_id`). |

### Validation & Strict Fields
All write schemas use Pydantic `extra="forbid"` — sending unknown fields (for example `{"role": "admin"}` in `PATCH /api/users/me`) returns `422 Unprocessable Entity`.

### Standard Error Format
```json
{
  "detail": "Human-readable error message"
}
```
| Status | Meaning |
| --- | --- |
| `400` | Business rule error (e.g. wrong current password, self-deactivation, assigning task to inactive user) |
| `401` | Missing, invalid, or expired JWT; invalid login credentials |
| `403` | Authenticated but not permitted (member calling admin route, editing another user's task, reassigning as member, deactivated account) |
| `404` | Resource not found |
| `409` | Conflict (e.g. duplicate employee email, case-insensitive) |
| `422` | Request validation error |
| `429` | Login rate limit exceeded (`5` attempts per `60s` per IP + email when Redis is up) |
| `503` | Database unreachable (on `/api/health`) |

### Enums
- **`user_role`**: `"admin"` | `"member"`
- **`task_status`**: `"todo"` | `"in_progress"` | `"in_review"` | `"completed"`
- **`task_priority`**: `"low"` | `"medium"` | `"high"` | `"critical"`

### Redis Caching & Fail-Open Behavior
| Cache Key (Redis Hash) | Cached Endpoint | TTL | Invalidated After DB Commit By |
| --- | --- | --- | --- |
| `dashboard:summary` | `GET /api/dashboard` | `60s` | Any project, task, or employee write |
| `projects:list` | `GET /api/projects` (field `<limit>:<offset>`) | `60s` | Any project or task write |
| `project:{id}` | `GET /api/projects/{id}` | `60s` | Writes to that project or its tasks |

If Redis is temporarily unreachable, cache reads/writes/invalidations and login rate limits fail open gracefully and fall through to PostgreSQL without crashing requests.

---

## 2. Endpoint Summary

| Group | Method | Path | Access | Status |
| --- | --- | --- | --- | --- |
| Health | `GET` | `/api/health` | Public | `200` / `503` |
| Auth | `POST` | `/api/auth/login` | Public | `200` |
| Auth | `POST` | `/api/auth/change-password` | Any Auth | `204` |
| Users | `GET` | `/api/users/me` | Any Auth | `200` |
| Users | `PATCH` | `/api/users/me` | Any Auth | `200` |
| Users | `GET` | `/api/users` | Any Auth | `200` |
| Users | `GET` | `/api/users/{employee_id}` | Any Auth | `200` |
| Admin | `POST` | `/api/admin/employees` | Admin | `201` |
| Admin | `PATCH` | `/api/admin/employees/{employee_id}/status` | Admin | `200` |
| Projects | `GET` | `/api/projects` | Any Auth | `200` |
| Projects | `GET` | `/api/projects/{project_id}` | Any Auth | `200` |
| Projects | `POST` | `/api/projects` | Admin | `201` |
| Projects | `PATCH` | `/api/projects/{project_id}` | Admin | `200` |
| Projects | `DELETE` | `/api/projects/{project_id}` | Admin | `204` |
| Tasks | `GET` | `/api/projects/{project_id}/tasks` | Any Auth | `200` |
| Tasks | `GET` | `/api/tasks/{task_id}` | Any Auth | `200` |
| Tasks | `POST` | `/api/projects/{project_id}/tasks` | Admin | `201` |
| Tasks | `PATCH` | `/api/tasks/{task_id}` | Admin / Assignee | `200` |
| Tasks | `DELETE` | `/api/tasks/{task_id}` | Admin | `204` |
| Dashboard | `GET` | `/api/dashboard` | Any Auth | `200` |

---

## 3. Health

### `GET /api/health`
**Access**: Public. Probes PostgreSQL (`SELECT 1`) and Redis (`PING`). Degraded Redis still returns HTTP `200` as long as PostgreSQL is healthy.

**Response `200 OK`**
```json
{
  "status": "ok",
  "database": "ok",
  "redis": "ok"
}
```
*(When Redis is down: `"redis": "degraded"` with HTTP `200`. When DB is down: `"status": "error"`, `"database": "error"` with HTTP `503`.)*

---

## 4. Authentication

### `POST /api/auth/login`
**Access**: Public (rate-limited: `5` attempts per `60s` per client IP + email via Redis).

**Request Body**
```json
{
  "email": "admin@example.com",
  "password": "ChangeMeAdmin!123"
}
```
- `email`: valid email address (`EmailStr`).
- `password`: string, `1..72` characters.

**Response `200 OK`**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer",
  "expires_in": 3600,
  "user": {
    "id": "2cfe5605-753c-4eee-a169-beab3e1efc66",
    "email": "admin@example.com",
    "role": "admin",
    "name": "Team Lead Admin",
    "job_title": "Engineering Manager",
    "bio": null,
    "avatar_url": null,
    "is_active": true,
    "created_at": "2026-12-28T03:57:23.459271Z",
    "updated_at": "2026-12-28T03:57:23.459271Z"
  }
}
```
**Errors**: `401` (wrong email/password), `403` (account deactivated), `422` (invalid format), `429` (rate limit exceeded).

---

### `POST /api/auth/change-password`
**Access**: Any authenticated active user.

**Request Body**
```json
{
  "current_password": "OldPassword!123",
  "new_password": "NewStrongPassword!456"
}
```
- `new_password`: `8..72` characters (max 72 UTF-8 bytes for `bcrypt`).

**Response**: `204 No Content`.

**Errors**: `400` (current password incorrect), `401` / `403`, `422`.

---

## 5. Users & Profiles

### `GET /api/users/me`
**Access**: Any authenticated active user.

**Response `200 OK`**: `EmployeePublic` object (same shape as `user` in login response).

---

### `PATCH /api/users/me`
**Access**: Any authenticated active user. Updates only safe self-editable fields (`role`, `is_active`, `email`, and password are forbidden here).

**Request Body** *(all fields optional)*
```json
{
  "name": "Priya Sharma",
  "job_title": "Senior Backend Engineer",
  "bio": "Building reliable APIs and distributed systems.",
  "avatar_url": "https://example.com/avatars/priya.png"
}
```
- `name`: `1..120` chars, non-blank after trimming.
- `job_title`: max `120` chars (nullable).
- `bio`: max `2000` chars (nullable).
- `avatar_url`: max `2048` chars, must use `http://` or `https://` scheme (nullable).

**Response `200 OK`**: Updated `EmployeePublic`. Invalidates `dashboard:summary` and writes `employee.profile_updated` to `activity_logs`.

---

### `GET /api/users`
**Access**: Any authenticated active user.

**Query Parameters**
| Param | Type | Default | Constraints |
| --- | --- | --- | --- |
| `include_inactive` | `bool` | `true` | `true` / `false` |
| `limit` | `int` | `100` | `1..200` |
| `offset` | `int` | `0` | `>= 0` |

**Response `200 OK`**
```json
{
  "items": [
    {
      "id": "2cfe5605-753c-4eee-a169-beab3e1efc66",
      "email": "admin@example.com",
      "role": "admin",
      "name": "Team Lead Admin",
      "job_title": "Engineering Manager",
      "bio": null,
      "avatar_url": null,
      "is_active": true,
      "created_at": "2026-12-28T03:57:23.459271Z",
      "updated_at": "2026-12-28T03:57:23.459271Z"
    }
  ],
  "total": 1
}
```

---

### `GET /api/users/{employee_id}`
**Access**: Any authenticated active user. Returns public profile plus task summary and up to 25 most recently updated assigned tasks (no N+1 queries).

**Response `200 OK`**
```json
{
  "id": "8b7d4c10-...",
  "email": "priya@example.com",
  "role": "member",
  "name": "Priya Sharma",
  "job_title": "Backend Engineer",
  "bio": "APIs and PostgreSQL",
  "avatar_url": null,
  "is_active": true,
  "created_at": "2026-12-28T04:00:00Z",
  "updated_at": "2026-12-28T04:00:00Z",
  "task_summary": {
    "total_assigned": 4,
    "todo": 1,
    "in_progress": 1,
    "in_review": 0,
    "completed": 2
  },
  "assigned_tasks": [
    {
      "id": "c31f...",
      "project_id": "a12b...",
      "project_name": "Core Platform",
      "title": "Add rate limiting",
      "status": "in_progress",
      "priority": "high",
      "updated_at": "2026-12-28T04:10:00Z"
    }
  ]
}
```

---

## 6. Admin — Employee Management

### `POST /api/admin/employees`
**Access**: **Admin only** (`403` for members).

Generates a cryptographically secure temporary password, stores its `bcrypt` hash (computed in a threadpool), writes `employee.onboarded` to `activity_logs`, invalidates `dashboard:summary`, and queues a welcome email via FastAPI `BackgroundTasks`.

**Request Body**
```json
{
  "email": "priya@example.com",
  "name": "Priya Sharma",
  "role": "member",
  "job_title": "Backend Engineer",
  "bio": null,
  "avatar_url": null
}
```

**Response `201 Created`**
```json
{
  "employee": {
    "id": "8b7d4c10-...",
    "email": "priya@example.com",
    "role": "member",
    "name": "Priya Sharma",
    "job_title": "Backend Engineer",
    "bio": null,
    "avatar_url": null,
    "is_active": true,
    "created_at": "2026-12-28T04:00:00Z",
    "updated_at": "2026-12-28T04:00:00Z"
  },
  "email_queued": false,
  "temporary_password": "one-time-random-password"
}
```
> When `SMTP_ENABLED=true`, `email_queued` is `true` and `temporary_password` is `null` (sent only via email).

**Errors**: `403` (not admin), `409` (email already exists), `422`.

---

### `PATCH /api/admin/employees/{employee_id}/status`
**Access**: **Admin only** (`403` for members). Soft-activates or deactivates an employee without deleting historical tasks or audit logs.

**Request Body**
```json
{
  "is_active": false
}
```

**Response `200 OK`**: Updated `EmployeePublic`.

**Errors**: `400` (admin cannot deactivate themselves), `403`, `404`.

---

## 7. Projects

All project responses include computed SQL aggregate metrics (`LEFT JOIN tasks`):
- `total_tasks` (`int`)
- `completed_tasks` (`int`)
- `completion_percentage` (`float`, safely `0.0` when `total_tasks == 0`, rounded to 1 decimal place)

### `GET /api/projects`
**Access**: Any authenticated active user. **Redis cached** under hash `projects:list` (field `<limit>:<offset>`).

**Query Parameters**: `limit` (`1..200`, default `50`), `offset` (`>= 0`, default `0`).

**Response `200 OK`**
```json
{
  "items": [
    {
      "id": "a12b...",
      "name": "Core Platform",
      "description": "Backend and API roadmap",
      "created_by": "2cfe...",
      "creator_name": "Team Lead Admin",
      "total_tasks": 4,
      "completed_tasks": 2,
      "completion_percentage": 50.0,
      "created_at": "2026-12-28T04:00:00Z",
      "updated_at": "2026-12-28T04:05:00Z"
    }
  ],
  "total": 1
}
```

---

### `GET /api/projects/{project_id}`
**Access**: Any authenticated active user. **Redis cached** under `project:{id}`.

**Response `200 OK`**: Single project object (same shape as `items[0]` above). **Errors**: `404`.

---

### `POST /api/projects`
**Access**: **Admin only** (`403` for members). Writes `project.created` to `activity_logs` and invalidates `projects:list`, `project:{id}`, `dashboard:summary`.

**Request Body**
```json
{
  "name": "Core Platform",
  "description": "Backend and API roadmap"
}
```
- `name`: `1..200` chars, non-blank.
- `description`: max `10000` chars (nullable).

**Response `201 Created`**: Created project object.

---

### `PATCH /api/projects/{project_id}`
**Access**: **Admin only** (`403` for members). Writes `project.updated` (with before/after diff) and invalidates caches.

**Request Body** *(all fields optional)*
```json
{
  "name": "Core Platform v2",
  "description": "Updated scope"
}
```

**Response `200 OK`**: Updated project object. **Errors**: `403`, `404`.

---

### `DELETE /api/projects/{project_id}`
**Access**: **Admin only** (`403` for members). Deletes the project and cascades deletion to its tasks (`ON DELETE CASCADE`); `activity_logs.project_id` is set to `NULL` (`ON DELETE SET NULL`) so audit history remains intact.

**Response**: `204 No Content`. **Errors**: `403`, `404`.

---

## 8. Tasks

### `GET /api/projects/{project_id}/tasks`
**Access**: Any authenticated active user. Executes parameterized PostgreSQL filtering, escaped `ILIKE` search (backed by `pg_trgm` GIN indexes), and custom `CASE` priority sorting (`critical > high > medium > low`, not alphabetical).

**Query Parameters**
| Param | Type | Default | Notes |
| --- | --- | --- | --- |
| `status` | `task_status` | *none* | `todo`, `in_progress`, `in_review`, `completed` |
| `priority` | `task_priority` | *none* | `low`, `medium`, `high`, `critical` |
| `assignee_id` | `uuid` | *none* | Filter by assigned employee |
| `q` | `string` | *none* | Case-insensitive substring search on `title` & `description` (max `200`, wildcards `%`/`_`/`\` escaped) |
| `sort_by` | `enum` | `created_at` | `created_at` or `priority` |
| `sort_dir` | `enum` | `desc` | `asc` or `desc` |
| `limit` | `int` | `100` | `1..200` |
| `offset` | `int` | `0` | `>= 0` |

**Response `200 OK`**
```json
{
  "items": [
    {
      "id": "c31f...",
      "project_id": "a12b...",
      "project_name": "Core Platform",
      "assignee_id": "8b7d...",
      "assignee": {
        "id": "8b7d...",
        "name": "Priya Sharma",
        "email": "priya@example.com",
        "job_title": "Backend Engineer",
        "avatar_url": null,
        "role": "member",
        "is_active": true
      },
      "created_by": "2cfe...",
      "creator": {
        "id": "2cfe...",
        "name": "Team Lead Admin",
        "email": "admin@example.com",
        "job_title": "Engineering Manager",
        "avatar_url": null,
        "role": "admin",
        "is_active": true
      },
      "title": "Add rate limiting",
      "description": "Protect login endpoint using Redis",
      "status": "in_progress",
      "priority": "critical",
      "created_at": "2026-12-28T04:00:00Z",
      "updated_at": "2026-12-28T04:10:00Z"
    }
  ],
  "total": 1
}
```

---

### `GET /api/tasks/{task_id}`
**Access**: Any authenticated active user. Returns single task with joined `project_name`, `assignee`, and `creator`. **Errors**: `404`.

---

### `POST /api/projects/{project_id}/tasks`
**Access**: **Admin only** (`403` for members). Validates project exists (`404`) and `assignee_id` (if given) exists (`404`) and is active (`400`). Writes `task.created`, invalidates `project:{project_id}`, `projects:list`, `dashboard:summary`, and queues assignment email via `BackgroundTasks` (skips self-email).

**Request Body**
```json
{
  "title": "Add rate limiting",
  "description": "Protect login endpoint using Redis",
  "assignee_id": "8b7d...",
  "status": "todo",
  "priority": "critical"
}
```
- `title`: `1..200` chars, non-blank.
- `description`: max `10000` chars (nullable).
- `assignee_id`: UUID (nullable).
- `status`: defaults to `"todo"`.
- `priority`: defaults to `"medium"`.

**Response `201 Created`**: Created `TaskResponse`.

---

### `PATCH /api/tasks/{task_id}`
**Access**: **Admin** OR **currently assigned employee**.
- Non-assigned members receive `403`.
- Assigned members attempting to change `assignee_id` receive `403`.
- Logs `task.reassigned` / `task.status_changed` / `task.updated` with field diffs.
- Invalidates `project:{project_id}`, `projects:list`, `dashboard:summary`.
- Queues SMTP update email to project lead, creator, current assignee, and previous assignee (deduplicated, skipping the actor).

**Request Body** *(all fields optional)*
```json
{
  "title": "Add Redis rate limiting",
  "description": "5 attempts per 60s per IP + email",
  "status": "in_review",
  "priority": "high",
  "assignee_id": "8b7d..."
}
```

**Response `200 OK`**: Updated `TaskResponse`.

---

### `DELETE /api/tasks/{task_id}`
**Access**: **Admin only** (`403` for members). Writes `task.deleted` to `activity_logs` and invalidates `project:{project_id}`, `projects:list`, `dashboard:summary`.

**Response**: `204 No Content`. **Errors**: `403`, `404`.

---

## 9. Dashboard

### `GET /api/dashboard`
**Access**: Any authenticated active user. **Redis cached** under `dashboard:summary` (TTL `60s`). Uses SQL aggregates and `DATE_TRUNC('day', created_at)` (zero-filled across the last 14 UTC days) with zero N+1 queries.

**Response `200 OK`**
```json
{
  "total_projects": 2,
  "total_employees": 4,
  "total_tasks": 12,
  "status_counts": {
    "todo": 3,
    "in_progress": 4,
    "in_review": 2,
    "completed": 3
  },
  "employee_distribution": [
    {
      "id": "8b7d...",
      "name": "Priya Sharma",
      "email": "priya@example.com",
      "job_title": "Backend Engineer",
      "avatar_url": null,
      "is_active": true,
      "assigned_tasks": 4,
      "completed_tasks": 2
    }
  ],
  "project_progress": [
    {
      "id": "a12b...",
      "name": "Core Platform",
      "total_tasks": 6,
      "completed_tasks": 3,
      "completion_percentage": 50.0
    }
  ],
  "activity_chart": [
    { "date": "2026-12-15", "count": 0 },
    { "date": "2026-12-28", "count": 7 }
  ],
  "recent_activity": [
    {
      "id": 14,
      "actor_id": "2cfe...",
      "actor_name": "Team Lead Admin",
      "project_id": "a12b...",
      "project_name": "Core Platform",
      "task_id": "c31f...",
      "task_title": "Add rate limiting",
      "action": "task.status_changed",
      "details": {
        "title": "Add rate limiting",
        "changes": { "status": { "from": "in_progress", "to": "in_review" } }
      },
      "created_at": "2026-12-28T04:10:00Z"
    }
  ]
}
```

---

## 10. Quick `curl` Verification

```bash
# Login
curl -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"ChangeMeAdmin!123"}'

# Authenticated dashboard call
curl http://localhost:8000/api/dashboard \
  -H "Authorization: Bearer <access_token>"
```
