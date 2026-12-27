# Testing, Redis, API & Autocannon Guide

One single reference file for running, testing, inspecting Redis, hitting API endpoints manually, and load-testing **ProjectFlow** with `autocannon`.

> Commands below are written for **Windows PowerShell** (matches this environment). Where useful, `curl.exe` is used instead of PowerShell's `curl` alias.

---

## 1. Start the Full Stack (Postgres + Redis + Backend + Frontend)

```powershell
# Build & start all 4 containers in the background and wait until healthy
docker compose up --build -d --wait

# Check container status
docker compose ps

# Follow live logs (Ctrl+C to stop watching)
docker compose logs -f
docker compose logs -f backend
```

### App URLs
| Service | URL |
| --- | --- |
| React Frontend | http://localhost:3000 |
| FastAPI Swagger UI (interactive API tester) | http://localhost:8000/docs |
| FastAPI Healthcheck | http://localhost:8000/api/health |
| PostgreSQL 17 | `localhost:5432` (`appuser` / `project_management`) |
| Redis 7 | `localhost:6379` |

### Default Login (when no `.env` file exists)
- **Admin email**: `admin@example.com`
- **Admin password**: `admin@123`
- **Members**: none pre-seeded — create them from **Team → Onboard employee**.

---

## 2. Testing Out the Website Manually

1. **Admin Login**: Open http://localhost:3000/login and sign in with `admin@example.com` / `admin@123`.
2. **Dashboard (`/dashboard`)**: Verify KPI cards, 14-day activity chart, task status chart, project progress bars, team workload table, and recent activity feed.
3. **Onboard a Member (`/team`)**:
   - Click **Onboard employee**, fill name/email/role=`Member`/job title, click **Create account**.
   - Since `SMTP_ENABLED=false` locally, copy the **one-time temporary password** shown in the modal.
4. **Create Project & Tasks (`/projects`)**:
   - Click **New project** → open the project (`/projects/<id>`).
   - Add tasks with different priorities (`low`, `medium`, `high`, `critical`) and statuses (`todo`, `in_progress`, `in_review`, `completed`).
   - Assign at least one task to your new member.
   - Test search (`q`), status/priority/assignee filters, and **Sort by: Priority (Critical > Low)**.
   - Complete a task and watch the completion percentage bar update automatically.
5. **Member Permissions Test**:
   - Click **Sign out** → log in as the newly onboarded member with their temp password.
   - Verify you **cannot** create/delete projects or tasks, or onboard/deactivate users (also enforced with HTTP `403` on the server).
   - Open your **assigned** task → verify you can change its status/details, and cannot reassign it.
   - Go to **My Profile (`/profile`)** → edit bio/title and change your temporary password.
6. **Deactivation Test**:
   - Log back in as Admin → **Team** → click **Deactivate** on the member.
   - Try logging in as that member → should fail immediately with `403 Account is deactivated`.
   - Click **Reactivate** to restore access.

---

## 3. Running Automated Test Scripts

### A. Backend `pytest` Suite (Isolated Test Database)
Always run `pytest` on a separate test database (`project_management_test`) so your main data is untouched (tests run `TRUNCATE ... CASCADE` between tests):

```powershell
# 1. Create a clean test database
docker compose exec -T postgres psql -U appuser -d postgres -c "DROP DATABASE IF EXISTS project_management_test;" -c "CREATE DATABASE project_management_test;"

# 2. Run Alembic baseline (schema.sql) + full pytest suite
docker compose run --rm --no-deps `
  -e DATABASE_URL=postgresql+asyncpg://appuser:change-me-strong-db-password@postgres:5432/project_management_test `
  backend sh -c "alembic upgrade head && pytest -v"

# 3. Clean up the temporary test database
docker compose exec -T postgres psql -U appuser -d postgres -c "DROP DATABASE IF EXISTS project_management_test;"
```

Run a **single** test by name:
```powershell
docker compose run --rm --no-deps `
  -e DATABASE_URL=postgresql+asyncpg://appuser:change-me-strong-db-password@postgres:5432/project_management_test `
  backend pytest -v -k test_member_gets_403
```

### B. Frontend Typecheck & Production Build
```powershell
cd frontend
npm run typecheck    # TypeScript strict check (tsc --noEmit)
npm run build        # Typecheck + Vite production bundle into dist/
cd ..
```

---

## 4. Working With Redis (Turn On/Off, Inspect, Verify Caching)

Redis starts automatically inside Docker Compose (`project_management-redis-1`).

```powershell
# Check if Redis is running and responsive (returns PONG)
docker compose exec redis redis-cli ping

# Turn Redis ON (if stopped)
docker compose start redis

# Turn Redis OFF (to test graceful Postgres fallback!)
docker compose stop redis

# List all cached keys right now
docker compose exec redis redis-cli KEYS "*"

# Inspect cached values & TTL (in seconds)
docker compose exec redis redis-cli HGETALL "dashboard:summary"
docker compose exec redis redis-cli HGETALL "projects:list"
docker compose exec redis redis-cli TTL "dashboard:summary"

# Watch Redis commands LIVE in real time (great for seeing hit / miss / DEL!)
docker compose exec redis redis-cli MONITOR

# Clear all cached keys manually
docker compose exec redis redis-cli FLUSHDB
```

### Verify Redis Fail-Open Behavior
1. Stop Redis: `docker compose stop redis`
2. Check health: `curl.exe http://localhost:8000/api/health`
   - Expected: HTTP `200` with `{"status":"ok","database":"ok","redis":"degraded"}`
3. Refresh http://localhost:3000/dashboard — the app **keeps working** cleanly from PostgreSQL!
4. Turn Redis back on: `docker compose start redis`
5. Re-check health → `"redis":"ok"`.

---

## 5. Hitting API Requests Manually

### Option A: Swagger UI (Easiest)
1. Open http://localhost:8000/docs
2. Click `POST /api/auth/login` → **Try it out** → sign in with `admin@example.com` / `ChangeMeAdmin!123` → copy `access_token`.
3. Click **Authorize** (top right) → paste the token → click **Authorize**.
4. Now click **Try it out** on any endpoint!

### Option B: PowerShell (`Invoke-RestMethod`) — Full API Flow

```powershell
# 1. Healthcheck (no auth)
Invoke-RestMethod http://localhost:8000/api/health

# 2. Login & store JWT token in $hdr
$login = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8000/api/auth/login" `
  -ContentType "application/json" `
  -Body '{"email":"admin@example.com","password":"ChangeMeAdmin!123"}'
$token = $login.access_token
$hdr = @{ Authorization = "Bearer $token" }

# 3. Get own profile
Invoke-RestMethod -Uri "http://localhost:8000/api/users/me" -Headers $hdr

# 4. Create a project
$proj = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8000/api/projects" `
  -Headers $hdr -ContentType "application/json" `
  -Body '{"name":"Demo Project","description":"Created from PowerShell"}'
$projectId = $proj.id
$proj

# 5. Create two tasks in the project
$t1 = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8000/api/projects/$projectId/tasks" `
  -Headers $hdr -ContentType "application/json" `
  -Body '{"title":"Fix login timeout","priority":"critical","status":"in_progress"}'
$t2 = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8000/api/projects/$projectId/tasks" `
  -Headers $hdr -ContentType "application/json" `
  -Body '{"title":"Write onboarding docs","priority":"low","status":"completed"}'

# 6. Search, filter & custom priority sort (Critical > High > Medium > Low)
Invoke-RestMethod -Uri "http://localhost:8000/api/projects/$projectId/tasks?sort_by=priority&sort_dir=desc" -Headers $hdr
Invoke-RestMethod -Uri "http://localhost:8000/api/projects/$projectId/tasks?q=timeout&status=in_progress" -Headers $hdr

# 7. Check project completion bar (should be 50.0%)
Invoke-RestMethod -Uri "http://localhost:8000/api/projects/$projectId" -Headers $hdr

# 8. Dashboard summary (Redis cached)
Invoke-RestMethod -Uri "http://localhost:8000/api/dashboard" -Headers $hdr

# 9. Update a task status
Invoke-RestMethod -Method Patch `
  -Uri "http://localhost:8000/api/tasks/$($t1.id)" `
  -Headers $hdr -ContentType "application/json" `
  -Body '{"status":"completed"}'

# 10. Clean up demo project (cascades its tasks)
Invoke-RestMethod -Method Delete -Uri "http://localhost:8000/api/projects/$projectId" -Headers $hdr
```

### Option C: Quick `curl.exe` Examples
```powershell
curl.exe http://localhost:8000/api/health

# Login
curl.exe -X POST http://localhost:8000/api/auth/login `
  -H "Content-Type: application/json" `
  -d "{\"email\":\"admin@example.com\",\"password\":\"ChangeMeAdmin!123\"}"

# Authenticated request (replace YOUR_JWT)
curl.exe http://localhost:8000/api/dashboard -H "Authorization: Bearer YOUR_JWT"
```

---

## 6. Load & Stability Testing with `autocannon`

You do **not** have to install `autocannon` globally — `npx --yes autocannon` downloads and runs it automatically (Node.js is already installed).

> Tip: Do **not** hammer `POST /api/auth/login` with wrong passwords in `autocannon` — the Redis login rate limiter intentionally returns `429 Too Many Requests` after 5 attempts per 60 seconds!

```powershell
# 1. Get a fresh JWT token first
$login = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8000/api/auth/login" `
  -ContentType "application/json" `
  -Body '{"email":"admin@example.com","password":"admin@123"}'
$token = $login.access_token

# 2. Healthcheck baseline (25 concurrent connections for 10 seconds)
npx --yes autocannon -c 25 -d 10 "http://localhost:8000/api/health"

# 3. Cached Dashboard endpoint (Redis hit)
npx --yes autocannon -c 25 -d 10 -H "Authorization: Bearer $token" "http://localhost:8000/api/dashboard"

# 4. Cached Projects list (Redis hit)
npx --yes autocannon -c 25 -d 10 -H "Authorization: Bearer $token" "http://localhost:8000/api/projects"

# 5. Uncached Users directory (direct PostgreSQL query)
npx --yes autocannon -c 25 -d 10 -H "Authorization: Bearer $token" "http://localhost:8000/api/users"

# 6. Uncached Tasks filter + custom CASE priority sort (replace PROJECT_ID)
npx --yes autocannon -c 25 -d 10 -H "Authorization: Bearer $token" "http://localhost:8000/api/projects/PROJECT_ID/tasks?sort_by=priority&sort_dir=desc"
```

### Compare Redis ON vs Redis OFF
Run step 3 above with Redis **running**, then stop Redis (`docker compose stop redis`) and run step 3 again — you will immediately see throughput drop and latency rise as every dashboard request computes SQL aggregates directly in PostgreSQL (still returning HTTP `200` with zero crashes!). Start Redis again when done (`docker compose start redis`).

### How to Read `autocannon` Output
- **Latency (`50%`, `97.5%`, `99%`, `Max`)**: `50%` is median speed; `99%` is your worst 1-in-100 request (tail latency).
- **Req/Sec (`Avg`)**: throughput handled per second.
- **Errors / Timeouts / Non-2xx**: should stay `0` on read endpoints!

---

## 7. Quick PostgreSQL Inspection & Cleanup

```powershell
# Open psql shell inside the postgres container
docker compose exec postgres psql -U appuser -d project_management

# Useful one-liner SQL checks inside psql:
#   \dt
#   SELECT email, role, is_active FROM employees;
#   SELECT id, name, created_at FROM projects;
#   SELECT action, count(*) FROM activity_logs GROUP BY action;
#   \q

# Stop all containers (keeps database data in Docker volumes)
docker compose down

# Full wipe including database & Redis volumes (fresh start!)
docker compose down -v
```
