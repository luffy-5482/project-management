# ProjectFlow — Project Management Platform

**Product Submission & Screenshot Walkthrough**

| Field | Details |
| --- | --- |
| **Project Title** | ProjectFlow — Project & Team Management Platform |
| **Repository** | https://github.com/luffy-5482/project-management |
| **Backend Stack** | FastAPI, SQLAlchemy 2 (async), Alembic, PostgreSQL 17, Redis 7, PyJWT, bcrypt, aiosmtplib |
| **Frontend Stack** | React 19, Vite 6, React Router v7, TypeScript, Tailwind CSS (Dark & Light Mode), Recharts |
| **Infrastructure** | Docker, Docker Compose, Nginx (`nginx:alpine`) |
| **Author** | Tayyab |

---

## Overview

ProjectFlow is a role-based project and task management platform built for engineering teams. Admins can onboard/deactivate employees, manage projects with live SQL-computed completion bars, and assign/reassign tasks. Team members can browse projects, inspect teammate workload profiles, and update their assigned tasks while all permissions are enforced strictly on the server.

---

## Screenshots

> Replace each placeholder below with your captured image (save images inside a `docs/screenshots/` folder, e.g. `![Login Page](docs/screenshots/01-login-dark.png)`).

### 1. Login Page — Dark Mode

![alt text](image.png)

`[Screenshot: 01 — Login Page (Dark Mode)]`

---

### 2. Login Page — Light Mode
*Clean Swiss-style light mode view.*
![alt text](image-1.png)
`[Screenshot: 02 — Login Page (Light Mode)]`

---

### 3. Admin Operations Dashboard — Dark Mode
*Data-dense telemetry strip, pipeline distribution bar, 14-day activity velocity chart, status breakdown chart, project health matrix, team load matrix, and audit event stream.*

![alt text](image-3.png)
`[Screenshot: 03 — Admin Operations Dashboard (Dark Mode)]`

---

### 4. Admin Operations Dashboard — Light Mode

![alt text](image-2.png)
<!-- Add screenshot here -->
`[Screenshot: 04 — Admin Operations Dashboard (Light Mode)]`

---

### 5. Projects Directory
*Minimalist project list showing completion percentages, task ratios, and quick filter.*

<!-- Add screenshot here -->
`[Screenshot: 05 — Projects List]`
![alt text](image-4.png)
---

### 6. Project Detail & Task Filtering / Sorting
*Project header with completion bar, PostgreSQL search (`q`), status/priority/assignee filters, and custom priority sort (`Critical > High > Medium > Low`).*
![alt text](image-5.png)
<!-- Add screenshot here -->
`[Screenshot: 06 — Project Detail & Tasks]`

---

### 7. Task Create / Update Modal
*Admin task creation and editing modal (showing assignee, priority, and status controls).*
![alt text](image-6.png)
<!-- Add screenshot here -->
`[Screenshot: 07 — Task Modal]`

---

### 8. Team Directory & Employee Onboarding
*Organization directory with role badges, active/inactive status indicators, and onboarding modal displaying the one-time temporary password (when SMTP is disabled).*
![alt text](image-7.png)
<!-- Add screenshot here -->
`[Screenshot: 08 — Team Directory]`

<!-- Add screenshot here -->
![alt text](image-8.png)
`[Screenshot: 09 — Employee Onboarding Modal]`

---

### 9. Teammate Public Profile & Task Summary
*Public employee profile displaying task breakdown counts and assigned tasks.*
![alt text](image-9.png)
<!-- Add screenshot here -->
`[Screenshot: 10 — Teammate Profile]`

---

### 10. My Profile & Change Password
*Self-service profile editor (name, job title, bio, avatar URL) and password change form.*
![alt text](image-10.png)
<!-- Add screenshot here -->
`[Screenshot: 11 — My Profile & Password Settings]`

---
### 11. Load & Stability Benchmark (`autocannon`)
*Terminal output of `autocannon` testing cached vs. uncached API endpoints with zero errors.*

![alt text](image-11.png)
`[Screenshot: 12 — autocannon Benchmark Results]`

![alt text](image-12.png)
merged develop and tayyab-backend branch 
