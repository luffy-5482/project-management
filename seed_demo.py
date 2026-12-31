#!/usr/bin/env python3
"""Populate ProjectFlow with 10 demo users, 5 projects, members, tasks, issues, and comments.

Uses only the Python standard library and talks to the live HTTP API so that
activity logs, notifications, RBAC project memberships, and Redis cache
invalidation behave identically to real user actions.

Usage (laptop or Linux VM):
    python3 seed_demo.py
    python3 seed_demo.py --api-url http://172.16.8.30:8000

Environment overrides (optional):
    API_URL         (default: http://localhost:8000)
    ADMIN_EMAIL     (default: admin@example.com)
    ADMIN_PASSWORD  (default: admin@123)

NOTE: For development/demo environments only. Requires SMTP_ENABLED=false on the
backend so newly created accounts return their one-time temporary password for
setting the listed demo passwords below.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

DEMO_USERS: list[dict[str, str]] = [
    {
        "name": "Aarav Sharma",
        "email": "aarav.sharma@example.com",
        "role": "admin",
        "job_title": "Engineering Manager",
        "password": "Aarav@2026!",
    },
    {
        "name": "Priya Nair",
        "email": "priya.nair@example.com",
        "role": "member",
        "job_title": "Senior Backend Engineer",
        "password": "Priya@2026!",
    },
    {
        "name": "Rohan Verma",
        "email": "rohan.verma@example.com",
        "role": "member",
        "job_title": "API Engineer",
        "password": "Rohan@2026!",
    },
    {
        "name": "Maya Patel",
        "email": "maya.patel@example.com",
        "role": "member",
        "job_title": "Frontend Lead",
        "password": "Maya@2026!",
    },
    {
        "name": "Vikram Rao",
        "email": "vikram.rao@example.com",
        "role": "member",
        "job_title": "DevOps Engineer",
        "password": "Vikram@2026!",
    },
    {
        "name": "Ananya Iyer",
        "email": "ananya.iyer@example.com",
        "role": "member",
        "job_title": "QA Automation Engineer",
        "password": "Ananya@2026!",
    },
    {
        "name": "Kabir Mehta",
        "email": "kabir.mehta@example.com",
        "role": "member",
        "job_title": "Product Designer",
        "password": "Kabir@2026!",
    },
    {
        "name": "Sneha Kulkarni",
        "email": "sneha.kulkarni@example.com",
        "role": "member",
        "job_title": "React Developer",
        "password": "Sneha@2026!",
    },
    {
        "name": "Arjun Das",
        "email": "arjun.das@example.com",
        "role": "member",
        "job_title": "Site Reliability Engineer",
        "password": "Arjun@2026!",
    },
    {
        "name": "Diya Menon",
        "email": "diya.menon@example.com",
        "role": "member",
        "job_title": "Data Engineer",
        "password": "Diya@2026!",
    },
]

DEMO_PROJECTS: list[dict[str, Any]] = [
    {
        "name": "Core API v2",
        "description": "High-throughput FastAPI v2 endpoints, auth hardening, and Redis caching layer.",
        "members": [
            "aarav.sharma@example.com",
            "priya.nair@example.com",
            "rohan.verma@example.com",
            "vikram.rao@example.com",
        ],
        "tasks": [
            ("Design JWT rotation middleware", "Implement refresh token rotation and revocation checks.", "completed", "high", "priya.nair@example.com"),
            ("Optimize task list pagination query", "Eliminate N+1 joins on assignee and creator lookups.", "completed", "high", "rohan.verma@example.com"),
            ("Add Redis health fallback metrics", "Track cache hit/miss and graceful degradation counts.", "in_review", "medium", "vikram.rao@example.com"),
            ("Implement rate-limit burst config", "Expose configurable burst windows per endpoint group.", "in_progress", "high", "priya.nair@example.com"),
            ("Document OpenAPI error schemas", "Standardize 401/403/404/422 response examples.", "todo", "low", "rohan.verma@example.com"),
            ("Load test endpoints with autocannon", "Benchmark p95 latency at 50 concurrent connections.", "todo", "critical", "vikram.rao@example.com"),
        ],
        "issues": [
            (
                "Intermittent 500 on expired refresh token",
                "Occurs when concurrent tabs refresh the session simultaneously.",
                "critical",
                "priya.nair@example.com",
                "Hey @Rohan can you verify the race condition against your local stack?",
            ),
            (
                "Missing Retry-After header on 429",
                "Rate-limited clients should receive Retry-After seconds.",
                "medium",
                "rohan.verma@example.com",
                "Checking with @Vikram on nginx proxy header pass-through.",
            ),
        ],
    },
    {
        "name": "Mobile App Redesign",
        "description": "Refreshing navigation, dark mode contrast, Kanban gestures, and profile views.",
        "members": [
            "maya.patel@example.com",
            "kabir.mehta@example.com",
            "sneha.kulkarni@example.com",
            "ananya.iyer@example.com",
        ],
        "tasks": [
            ("Finalize design tokens for dark mode", "Audit obsidian zinc surfaces and emerald contrast ratios.", "completed", "high", "kabir.mehta@example.com"),
            ("Build responsive Kanban column drag", "Support touch and pointer reordering across columns.", "completed", "high", "maya.patel@example.com"),
            ("Implement notification inbox filter", "Add All / Unread / Read segmented toggle and badges.", "in_review", "medium", "sneha.kulkarni@example.com"),
            ("Polish profile avatar upload flow", "Add live preview, crop guidance, and error states.", "in_progress", "medium", "sneha.kulkarni@example.com"),
            ("Write E2E tests for login & reset", "Cover forced password change on first login.", "in_progress", "high", "ananya.iyer@example.com"),
            ("Accessibility keyboard audit", "Ensure modal focus traps and Escape close work everywhere.", "todo", "medium", "kabir.mehta@example.com"),
        ],
        "issues": [
            (
                "Dropdown clipped inside overflow table",
                "Status selector menu gets cropped on narrow mobile widths.",
                "high",
                "sneha.kulkarni@example.com",
                "Reproduced on 375px viewport — @Maya please review the fix.",
            ),
            (
                "Avatar flash before image load",
                "Fallback initials flicker briefly when switching tabs.",
                "low",
                "kabir.mehta@example.com",
                "Added cache-control headers; @Ananya please re-test on slow 3G.",
            ),
        ],
    },
    {
        "name": "Cloud Infrastructure & CI/CD",
        "description": "Docker hardening, automated backups, monitoring alerts, and zero-downtime deploys.",
        "members": [
            "vikram.rao@example.com",
            "arjun.das@example.com",
            "rohan.verma@example.com",
        ],
        "tasks": [
            ("Set up automated Postgres nightly backup", "Compress pg_dump artifacts and retain 14 days.", "completed", "critical", "arjun.das@example.com"),
            ("Harden Docker non-root runtime user", "Ensure backend runs without root privileges.", "completed", "high", "vikram.rao@example.com"),
            ("Configure uptime & disk alerts", "Trigger alerts when uploads volume exceeds 80%.", "in_review", "high", "arjun.das@example.com"),
            ("Add GitHub Actions pytest pipeline", "Spin up postgres:17 and redis:7 service containers.", "in_progress", "high", "vikram.rao@example.com"),
            ("Document VM rollback runbook", "Step-by-step guide to revert a failed release.", "todo", "medium", "rohan.verma@example.com"),
            ("Schedule weekly log cleanup cron", "Invoke POST /api/logs/cleanup with retention window.", "todo", "low", "arjun.das@example.com"),
        ],
        "issues": [
            (
                "Build cache bloat on staging VM",
                "Docker BuildKit cache grew past 18 GB after repeated deploys.",
                "high",
                "vikram.rao@example.com",
                "Added prune step proposal — @Arjun thoughts on weekly schedule?",
            ),
            (
                "TLS cert renewal warning",
                "Staging certificate expires within 21 days.",
                "medium",
                "arjun.das@example.com",
                "Checking certbot timer logs with @Vikram.",
            ),
        ],
    },
    {
        "name": "Analytics Dashboard",
        "description": "Executive velocity charts, team workload breakdowns, and CSV export tooling.",
        "members": [
            "diya.menon@example.com",
            "priya.nair@example.com",
            "maya.patel@example.com",
            "kabir.mehta@example.com",
        ],
        "tasks": [
            ("Build 14-day activity velocity query", "Use date_trunc UTC buckets with zero-filled days.", "completed", "high", "diya.menon@example.com"),
            ("Design KPI telemetry strip layout", "Display 6 core operational metrics cleanly on desktop.", "completed", "medium", "kabir.mehta@example.com"),
            ("Add project health matrix sorting", "Allow sorting by completion %, open tasks, or name.", "in_progress", "medium", "maya.patel@example.com"),
            ("Optimize employee workload SQL join", "Verify index usage on tasks(assignee_id, status).", "in_review", "high", "priya.nair@example.com"),
            ("Create monthly summary export spec", "Define CSV columns and RBAC scoping rules.", "todo", "low", "diya.menon@example.com"),
            ("Add empty-state chart illustrations", "Improve UX for brand-new workspaces with 0 tasks.", "todo", "low", "kabir.mehta@example.com"),
        ],
        "issues": [
            (
                "Timezone drift on daily chart bucket",
                "Late-night IST events appear on the previous UTC day label.",
                "medium",
                "diya.menon@example.com",
                "Documented UTC display — @Maya can we add a subtle UTC hint?",
            ),
            (
                "Slow initial dashboard load on cold cache",
                "First request after Redis flush takes ~250ms.",
                "low",
                "priya.nair@example.com",
                "Profiling SQL plans with @Diya.",
            ),
        ],
    },
    {
        "name": "Customer Portal QA & Security",
        "description": "Regression testing, RBAC isolation audits, and upload validation hardening.",
        "members": [
            "ananya.iyer@example.com",
            "aarav.sharma@example.com",
            "arjun.das@example.com",
            "sneha.kulkarni@example.com",
        ],
        "tasks": [
            ("Verify RBAC view isolation matrix", "Ensure members cannot read unassigned projects (403).", "completed", "critical", "ananya.iyer@example.com"),
            ("Test spoofed file upload rejection", "Upload .exe renamed to .png and expect HTTP 400.", "completed", "critical", "ananya.iyer@example.com"),
            ("Audit archived project write locks", "Confirm tasks, issues, and uploads are blocked.", "in_review", "high", "aarav.sharma@example.com"),
            ("Validate forced password change flow", "Check all API routes return 403 until reset.", "in_progress", "high", "sneha.kulkarni@example.com"),
            ("Run OWASP header verification", "Confirm nosniff, CORS allowlist, and JWT expiry.", "todo", "high", "arjun.das@example.com"),
            ("Compile final release sign-off report", "Summarize pass/fail metrics for stakeholders.", "todo", "medium", "aarav.sharma@example.com"),
        ],
        "issues": [
            (
                "Large PDF preview timeout",
                "Files near the 10 MB limit take too long on slow links.",
                "medium",
                "sneha.kulkarni@example.com",
                "Suggest streaming download option — @Arjun can we check nginx buffering?",
            ),
            (
                "Test matrix missing deactivated user case",
                "Add regression check for revoked JWT mid-session.",
                "high",
                "ananya.iyer@example.com",
                "Flagging for @Aarav before release freeze.",
            ),
        ],
    },
]


class ApiClient:
    def __init__(self, base_url: str) -> None:
        self.base_url = base_url.rstrip("/")

    def request(
        self,
        method: str,
        path: str,
        *,
        token: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> Any:
        url = f"{self.base_url}{path}"
        headers = {"Accept": "application/json"}
        data = None
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = f"Bearer {token}"

        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"{method} {path} -> HTTP {exc.code}: {body}") from exc
        except urllib.error.URLError as exc:
            raise RuntimeError(f"Cannot reach API at {self.base_url}: {exc.reason}") from exc


def login(client: ApiClient, email: str, password: str) -> str:
    res = client.request(
        "POST",
        "/api/auth/login",
        payload={"email": email, "password": password},
    )
    return res["access_token"]


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed demo data into ProjectFlow API.")
    parser.add_argument(
        "--api-url",
        default=os.getenv("API_URL", "http://localhost:8000"),
        help="Backend API base URL (default: http://localhost:8000)",
    )
    parser.add_argument(
        "--admin-email",
        default=os.getenv("ADMIN_EMAIL", "admin@example.com"),
        help="Existing admin email",
    )
    parser.add_argument(
        "--admin-password",
        default=os.getenv("ADMIN_PASSWORD", "admin@123"),
        help="Existing admin password",
    )
    args = parser.parse_args()

    client = ApiClient(args.api_url)
    print(f"Connecting to {client.base_url} ...")
    admin_token = login(client, args.admin_email, args.admin_password)
    print(f"Signed in as admin: {args.admin_email}")

    # 1. Fetch existing employees so the script is idempotent
    existing_users_resp = client.request(
        "GET", "/api/users?include_inactive=true&limit=200", token=admin_token
    )
    users_by_email: dict[str, dict[str, Any]] = {
        u["email"].lower(): u for u in existing_users_resp["items"]
    }

    created_users = 0
    smtp_warning = False
    for spec in DEMO_USERS:
        email = spec["email"].lower()
        if email in users_by_email:
            print(f"  [skip] User already exists: {email}")
            continue

        onboard = client.request(
            "POST",
            "/api/admin/employees",
            token=admin_token,
            payload={
                "email": email,
                "name": spec["name"],
                "role": spec["role"],
                "job_title": spec["job_title"],
            },
        )
        users_by_email[email] = onboard["employee"]
        created_users += 1

        temp_pw = onboard.get("temporary_password")
        if temp_pw:
            user_token = login(client, email, temp_pw)
            client.request(
                "POST",
                "/api/auth/change-password",
                token=user_token,
                payload={
                    "current_password": temp_pw,
                    "new_password": spec["password"],
                },
            )
            print(f"  [ok]   Created user: {email} (password set)")
        else:
            smtp_warning = True
            print(f"  [ok]   Created user: {email} (SMTP enabled — check email for temp password)")

    # 2. Fetch existing projects (active + archived) to keep idempotent
    existing_projects: dict[str, dict[str, Any]] = {}
    for archived in ("false", "true"):
        resp = client.request(
            "GET",
            f"/api/projects?archived={archived}&limit=200&refresh=true",
            token=admin_token,
        )
        for p in resp["items"]:
            existing_projects[p["name"].lower()] = p

    created_projects = 0
    created_tasks = 0
    created_issues = 0

    for proj_spec in DEMO_PROJECTS:
        pname = proj_spec["name"]
        if pname.lower() in existing_projects:
            print(f"  [skip] Project already exists: {pname}")
            continue

        project = client.request(
            "POST",
            "/api/projects",
            token=admin_token,
            payload={
                "name": pname,
                "description": proj_spec["description"],
            },
        )
        project_id = project["id"]
        created_projects += 1
        print(f"  [ok]   Created project: {pname}")

        # Add explicit project members
        for member_email in proj_spec["members"]:
            emp = users_by_email.get(member_email.lower())
            if not emp:
                continue
            client.request(
                "POST",
                f"/api/projects/{project_id}/members",
                token=admin_token,
                payload={"employee_id": emp["id"]},
            )

        # Create tasks
        task_ids: list[str] = []
        for title, desc, status_val, priority_val, assignee_email in proj_spec["tasks"]:
            assignee = users_by_email.get(assignee_email.lower())
            task = client.request(
                "POST",
                f"/api/projects/{project_id}/tasks",
                token=admin_token,
                payload={
                    "title": title,
                    "description": desc,
                    "status": status_val,
                    "priority": priority_val,
                    "assignee_id": assignee["id"] if assignee else None,
                },
            )
            task_ids.append(task["id"])
            created_tasks += 1

        # Create issues + @mention comments
        for idx, (title, desc, severity, assignee_email, comment_body) in enumerate(
            proj_spec["issues"]
        ):
            assignee = users_by_email.get(assignee_email.lower())
            issue = client.request(
                "POST",
                f"/api/projects/{project_id}/issues",
                token=admin_token,
                payload={
                    "title": title,
                    "description": desc,
                    "severity": severity,
                    "task_id": task_ids[idx] if idx < len(task_ids) else None,
                    "assignee_id": assignee["id"] if assignee else None,
                },
            )
            created_issues += 1
            client.request(
                "POST",
                f"/api/issues/{issue['id']}/comments",
                token=admin_token,
                payload={"body": comment_body},
            )

    print("\n" + "=" * 72)
    print(
        f"DONE! Created: {created_users} users, {created_projects} projects, "
        f"{created_tasks} tasks, {created_issues} issues."
    )
    print("=" * 72)
    print(f"{'NAME':<18} {'ROLE':<8} {'EMAIL':<30} {'PASSWORD'}")
    print("-" * 72)
    for spec in DEMO_USERS:
        pw_display = spec["password"] if not smtp_warning else "(sent via email)"
        print(f"{spec['name']:<18} {spec['role']:<8} {spec['email']:<30} {pw_display}")
    print("=" * 72)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except RuntimeError as err:
        print(f"ERROR: {err}", file=sys.stderr)
        raise SystemExit(1)
