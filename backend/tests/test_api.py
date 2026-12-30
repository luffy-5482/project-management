import uuid

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache as cache_module
from app.models.activity_log import ActivityLog
from app.models.base import TaskPriority, TaskStatus
from app.services import email_service


async def test_health_endpoint(client: AsyncClient):
    resp = await client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database"] == "ok"


async def test_login_success_and_no_password_hash_leaked(
    client: AsyncClient, admin_user
):
    emp, password, _ = admin_user
    resp = await client.post(
        "/api/auth/login",
        json={"email": emp.email, "password": password},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["token_type"] == "bearer"
    assert data["access_token"]
    assert data["user"]["email"] == emp.email
    assert "hashed_password" not in data["user"]
    assert "password" not in data["user"]

    bad = await client.post(
        "/api/auth/login",
        json={"email": emp.email, "password": "wrong-password"},
    )
    assert bad.status_code == 401

    unknown = await client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": password},
    )
    assert unknown.status_code == 401


async def test_member_gets_403_on_admin_endpoints(
    client: AsyncClient, admin_user, member_user, second_member_user
):
    _, _, admin_headers = admin_user
    member, _, member_headers = member_user
    other_member, _, _ = second_member_user

    proj_resp = await client.post(
        "/api/projects",
        headers=admin_headers,
        json={"name": "Core Platform", "description": "Admin created"},
    )
    assert proj_resp.status_code == 201
    project_id = proj_resp.json()["id"]

    task_resp = await client.post(
        f"/api/projects/{project_id}/tasks",
        headers=admin_headers,
        json={
            "title": "Other member task",
            "assignee_id": str(other_member.id),
            "priority": "high",
        },
    )
    assert task_resp.status_code == 201
    other_task_id = task_resp.json()["id"]

    # Member must get 403 on every admin route.
    assert (
        await client.post(
            "/api/admin/employees",
            headers=member_headers,
            json={"email": "new@example.com", "name": "New Hire"},
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/admin/employees/{other_member.id}/status",
            headers=member_headers,
            json={"is_active": False},
        )
    ).status_code == 403
    assert (
        await client.post(
            "/api/projects",
            headers=member_headers,
            json={"name": "Unauthorized Project"},
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/projects/{project_id}",
            headers=member_headers,
            json={"name": "Tampered"},
        )
    ).status_code == 403
    assert (
        await client.delete(
            f"/api/projects/{project_id}",
            headers=member_headers,
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/projects/{project_id}/tasks",
            headers=member_headers,
            json={"title": "Unauthorized Task"},
        )
    ).status_code == 403
    assert (
        await client.delete(
            f"/api/tasks/{other_task_id}",
            headers=member_headers,
        )
    ).status_code == 403

    # Member cannot edit a task assigned to someone else.
    assert (
        await client.patch(
            f"/api/tasks/{other_task_id}",
            headers=member_headers,
            json={"status": "completed"},
        )
    ).status_code == 403

    # Member assigned to a task can update status, but cannot reassign it.
    own_task_resp = await client.post(
        f"/api/projects/{project_id}/tasks",
        headers=admin_headers,
        json={
            "title": "Member own task",
            "assignee_id": str(member.id),
            "priority": "medium",
        },
    )
    assert own_task_resp.status_code == 201
    own_task_id = own_task_resp.json()["id"]

    assert (
        await client.patch(
            f"/api/tasks/{own_task_id}",
            headers=member_headers,
            json={"assignee_id": str(other_member.id)},
        )
    ).status_code == 403

    ok_update = await client.patch(
        f"/api/tasks/{own_task_id}",
        headers=member_headers,
        json={"status": "in_progress", "description": "Started working on it"},
    )
    assert ok_update.status_code == 200
    assert ok_update.json()["status"] == "in_progress"


async def test_deactivated_user_blocked_on_login_and_existing_jwt(
    client: AsyncClient, admin_user, member_user
):
    _, _, admin_headers = admin_user
    member, member_password, member_headers = member_user

    # Active user can access /me.
    assert (await client.get("/api/users/me", headers=member_headers)).status_code == 200

    # Admin deactivates member.
    deactivate = await client.patch(
        f"/api/admin/employees/{member.id}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deactivate.status_code == 200
    assert deactivate.json()["is_active"] is False

    # Previously issued JWT is immediately rejected.
    assert (await client.get("/api/users/me", headers=member_headers)).status_code == 403
    assert (await client.get("/api/projects", headers=member_headers)).status_code == 403
    assert (await client.get("/api/dashboard", headers=member_headers)).status_code == 403

    # Re-login is rejected.
    login_resp = await client.post(
        "/api/auth/login",
        json={"email": member.email, "password": member_password},
    )
    assert login_resp.status_code == 403

    # Admin cannot assign new tasks to a deactivated employee.
    proj_resp = await client.post(
        "/api/projects",
        headers=admin_headers,
        json={"name": "Active Project"},
    )
    assert proj_resp.status_code == 201
    bad_assign = await client.post(
        f"/api/projects/{proj_resp.json()['id']}/tasks",
        headers=admin_headers,
        json={"title": "Ghost Task", "assignee_id": str(member.id)},
    )
    assert bad_assign.status_code == 400


async def test_onboarding_profile_and_email_background_task(
    client: AsyncClient, admin_user, monkeypatch
):
    sent_welcome: list[tuple[str, str]] = []

    async def fake_welcome(email: str, name: str, temp_password: str) -> bool:
        sent_welcome.append((email, name))
        assert len(temp_password) >= 8
        return True

    monkeypatch.setattr(email_service, "send_welcome_email", fake_welcome)

    _, _, admin_headers = admin_user
    onboard = await client.post(
        "/api/admin/employees",
        headers=admin_headers,
        json={
            "email": "dana@example.com",
            "name": "Dana Dev",
            "role": "member",
            "job_title": "Backend Engineer",
        },
    )
    assert onboard.status_code == 201
    body = onboard.json()
    assert body["employee"]["email"] == "dana@example.com"
    assert "hashed_password" not in body["employee"]
    assert body["temporary_password"]
    assert sent_welcome == [("dana@example.com", "Dana Dev")]

    # Duplicate email returns 409 (case-insensitive).
    dup = await client.post(
        "/api/admin/employees",
        headers=admin_headers,
        json={"email": "DANA@example.com", "name": "Duplicate Dana"},
    )
    assert dup.status_code == 409

    # New employee can log in with the temporary password, must change it first.
    login_resp = await client.post(
        "/api/auth/login",
        json={"email": "dana@example.com", "password": body["temporary_password"]},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["must_change_password"] is True
    temp_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    # Blocked from workspace endpoints until password is changed (403).
    assert (await client.get("/api/users/me", headers=temp_headers)).status_code == 200
    assert (await client.get("/api/projects", headers=temp_headers)).status_code == 403
    assert (
        await client.patch(
            "/api/users/me",
            headers=temp_headers,
            json={"bio": "Blocked before reset"},
        )
    ).status_code == 403

    # Cannot reuse temporary password as the new password (400).
    same_pw = await client.post(
        "/api/auth/change-password",
        headers=temp_headers,
        json={
            "current_password": body["temporary_password"],
            "new_password": body["temporary_password"],
        },
    )
    assert same_pw.status_code == 400

    # Set a permanent password, then re-login with the new password.
    changed = await client.post(
        "/api/auth/change-password",
        headers=temp_headers,
        json={
            "current_password": body["temporary_password"],
            "new_password": "DanaNewPermanent!99",
        },
    )
    assert changed.status_code == 204

    relogin = await client.post(
        "/api/auth/login",
        json={"email": "dana@example.com", "password": "DanaNewPermanent!99"},
    )
    assert relogin.status_code == 200
    assert relogin.json()["user"]["must_change_password"] is False
    dana_headers = {"Authorization": f"Bearer {relogin.json()['access_token']}"}

    update_me = await client.patch(
        "/api/users/me",
        headers=dana_headers,
        json={"bio": "Love building APIs", "job_title": "Senior Backend Engineer"},
    )
    assert update_me.status_code == 200
    assert update_me.json()["bio"] == "Love building APIs"

    # Cannot escalate own role via profile patch.
    escalate = await client.patch(
        "/api/users/me",
        headers=dana_headers,
        json={"role": "admin"},
    )
    assert escalate.status_code == 422


async def test_projects_completion_bars_tasks_search_and_priority_sort(
    client: AsyncClient, db_session: AsyncSession, admin_user, member_user
):
    _, _, admin_headers = admin_user
    member, _, member_headers = member_user

    # Project with zero tasks should safely return 0.0%.
    proj = await client.post(
        "/api/projects",
        headers=admin_headers,
        json={"name": "Apollo", "description": "Launch tracker"},
    )
    assert proj.status_code == 201
    project_id = proj.json()["id"]
    assert proj.json()["completion_percentage"] == 0.0
    assert proj.json()["total_tasks"] == 0

    # Create one task of each priority (alphabetical order != priority order!).
    created = []
    for title, priority, status_val in [
        ("Low alpha task", TaskPriority.LOW.value, TaskStatus.TODO.value),
        ("Critical beta outage", TaskPriority.CRITICAL.value, TaskStatus.COMPLETED.value),
        ("High gamma spec", TaskPriority.HIGH.value, TaskStatus.IN_REVIEW.value),
        ("Medium delta fix", TaskPriority.MEDIUM.value, TaskStatus.IN_PROGRESS.value),
    ]:
        r = await client.post(
            f"/api/projects/{project_id}/tasks",
            headers=admin_headers,
            json={
                "title": title,
                "description": f"Details about {title}",
                "assignee_id": str(member.id),
                "priority": priority,
                "status": status_val,
            },
        )
        assert r.status_code == 201
        created.append(r.json())

    # Custom priority CASE sort DESC -> critical, high, medium, low.
    sorted_desc = await client.get(
        f"/api/projects/{project_id}/tasks?sort_by=priority&sort_dir=desc",
        headers=member_headers,
    )
    assert sorted_desc.status_code == 200
    assert [t["priority"] for t in sorted_desc.json()["items"]] == [
        "critical",
        "high",
        "medium",
        "low",
    ]

    # Search q (case-insensitive) + status filter.
    searched = await client.get(
        f"/api/projects/{project_id}/tasks?q=OUTAGE",
        headers=member_headers,
    )
    assert searched.status_code == 200
    assert len(searched.json()["items"]) == 1
    assert searched.json()["items"][0]["title"] == "Critical beta outage"

    filtered = await client.get(
        f"/api/projects/{project_id}/tasks?status=in_review&assignee_id={member.id}",
        headers=member_headers,
    )
    assert filtered.status_code == 200
    assert len(filtered.json()["items"]) == 1

    # Verify completion bar invalidated & updated (1 of 4 completed = 25.0%).
    proj_after = await client.get(f"/api/projects/{project_id}", headers=member_headers)
    assert proj_after.status_code == 200
    assert proj_after.json()["total_tasks"] == 4
    assert proj_after.json()["completed_tasks"] == 1
    assert proj_after.json()["completion_percentage"] == 25.0

    # Complete another task as assigned member -> 50.0%.
    low_task_id = created[0]["id"]
    done_resp = await client.patch(
        f"/api/tasks/{low_task_id}",
        headers=member_headers,
        json={"status": "completed"},
    )
    assert done_resp.status_code == 200

    proj_list = await client.get("/api/projects", headers=member_headers)
    assert proj_list.status_code == 200
    assert proj_list.json()["items"][0]["completion_percentage"] == 50.0

    # Dashboard summary matches live DB.
    dash = await client.get("/api/dashboard", headers=member_headers)
    assert dash.status_code == 200
    summary = dash.json()
    assert summary["total_projects"] == 1
    assert summary["total_employees"] == 2
    assert summary["total_tasks"] == 4
    assert summary["status_counts"] == {
        "todo": 0,
        "in_progress": 1,
        "in_review": 1,
        "completed": 2,
    }
    assert len(summary["activity_chart"]) == 14
    assert summary["activity_chart"][-1]["count"] >= 6
    assert summary["project_progress"][0]["completion_percentage"] == 50.0

    # Teammate profile includes task summary.
    profile = await client.get(f"/api/users/{member.id}", headers=admin_headers)
    assert profile.status_code == 200
    assert profile.json()["task_summary"]["total_assigned"] == 4
    assert profile.json()["task_summary"]["completed"] == 2
    assert "hashed_password" not in profile.json()

    # Activity logs written to PostgreSQL.
    logs = (await db_session.execute(select(ActivityLog))).scalars().all()
    assert any(l.action == "project.created" for l in logs)
    assert any(l.action == "task.created" for l in logs)
    assert any(l.action == "task.status_changed" for l in logs)

    # Deleting project cascades tasks cleanly.
    del_resp = await client.delete(f"/api/projects/{project_id}", headers=admin_headers)
    assert del_resp.status_code == 204
    assert (
        await client.get(f"/api/projects/{project_id}", headers=admin_headers)
    ).status_code == 404
    assert (
        await client.get(f"/api/tasks/{low_task_id}", headers=admin_headers)
    ).status_code == 404


async def test_admin_cannot_deactivate_self(client: AsyncClient, admin_user):
    admin, _, admin_headers = admin_user
    resp = await client.patch(
        f"/api/admin/employees/{admin.id}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert resp.status_code == 400


async def test_nonexistent_ids_return_404(client: AsyncClient, admin_user):
    _, _, admin_headers = admin_user
    missing = uuid.uuid4()
    assert (
        await client.get(f"/api/projects/{missing}", headers=admin_headers)
    ).status_code == 404
    assert (
        await client.get(f"/api/tasks/{missing}", headers=admin_headers)
    ).status_code == 404
    assert (
        await client.get(f"/api/users/{missing}", headers=admin_headers)
    ).status_code == 404


async def test_login_rate_limiting_and_task_update_email(
    client: AsyncClient, admin_user, member_user, monkeypatch
):
    admin, _, admin_headers = admin_user
    member, _, member_headers = member_user

    sent_updates: list[tuple[list[str], str]] = []

    async def fake_updated_email(recipients, project_name, task_title, actor_name, changes):
        sent_updates.append((recipients, task_title))
        return True

    monkeypatch.setattr(email_service, "send_task_updated_email", fake_updated_email)

    proj = await client.post(
        "/api/projects", headers=admin_headers, json={"name": "Email Test Project"}
    )
    assert proj.status_code == 201
    task = await client.post(
        f"/api/projects/{proj.json()['id']}/tasks",
        headers=admin_headers,
        json={"title": "Notify Lead", "assignee_id": str(member.id)},
    )
    assert task.status_code == 201

    # Member updates task status -> lead gets emailed, actor (member) skipped.
    upd = await client.patch(
        f"/api/tasks/{task.json()['id']}",
        headers=member_headers,
        json={"status": "in_review"},
    )
    assert upd.status_code == 200
    assert len(sent_updates) == 1
    assert admin.email in sent_updates[0][0]
    assert member.email not in sent_updates[0][0]

    # Six rapid wrong login attempts trigger 429 when Redis is available.
    statuses = []
    for _ in range(6):
        r = await client.post(
            "/api/auth/login",
            json={"email": "ratelimit@example.com", "password": "wrong"},
        )
        statuses.append(r.status_code)
    assert statuses[:5] == [401, 401, 401, 401, 401]
    assert statuses[5] == 429


async def test_unauthenticated_and_invalid_jwt_return_401(client: AsyncClient):
    for method, url in [
        ("GET", "/api/users/me"),
        ("GET", "/api/users"),
        ("GET", "/api/projects"),
        ("GET", "/api/dashboard"),
    ]:
        resp = await client.request(method, url)
        assert resp.status_code == 401

        bad = await client.request(
            method, url, headers={"Authorization": "Bearer not.a.valid.jwt"}
        )
        assert bad.status_code == 401


async def test_change_password_flow(client: AsyncClient, member_user):
    member, old_password, headers = member_user

    wrong = await client.post(
        "/api/auth/change-password",
        headers=headers,
        json={"current_password": "WrongPassword!", "new_password": "NewStrongPass!456"},
    )
    assert wrong.status_code == 400

    ok = await client.post(
        "/api/auth/change-password",
        headers=headers,
        json={"current_password": old_password, "new_password": "NewStrongPass!456"},
    )
    assert ok.status_code == 204

    old_login = await client.post(
        "/api/auth/login",
        json={"email": member.email, "password": old_password},
    )
    assert old_login.status_code == 401

    new_login = await client.post(
        "/api/auth/login",
        json={"email": member.email, "password": "NewStrongPass!456"},
    )
    assert new_login.status_code == 200


async def test_redis_cache_population_and_invalidation(
    client: AsyncClient, admin_user
):
    _, _, admin_headers = admin_user

    proj = await client.post(
        "/api/projects",
        headers=admin_headers,
        json={"name": "Cache Test Project"},
    )
    assert proj.status_code == 201
    project_id = proj.json()["id"]

    # First GET populates Redis hashes.
    assert (await client.get("/api/projects", headers=admin_headers)).status_code == 200
    assert (
        await client.get(f"/api/projects/{project_id}", headers=admin_headers)
    ).status_code == 200
    assert (await client.get("/api/dashboard", headers=admin_headers)).status_code == 200

    assert await cache_module.redis.exists("projects:list") == 1
    assert await cache_module.redis.exists(f"project:{project_id}") == 1
    assert await cache_module.redis.exists("dashboard:summary") == 1

    # Creating a task invalidates all three cache keys immediately.
    task = await client.post(
        f"/api/projects/{project_id}/tasks",
        headers=admin_headers,
        json={"title": "Invalidate caches"},
    )
    assert task.status_code == 201
    assert await cache_module.redis.exists("projects:list") == 0
    assert await cache_module.redis.exists(f"project:{project_id}") == 0
    assert await cache_module.redis.exists("dashboard:summary") == 0


async def test_search_escapes_sql_like_wildcards(client: AsyncClient, admin_user):
    _, _, admin_headers = admin_user

    proj = await client.post(
        "/api/projects",
        headers=admin_headers,
        json={"name": "Wildcard Project"},
    )
    assert proj.status_code == 201
    project_id = proj.json()["id"]

    await client.post(
        f"/api/projects/{project_id}/tasks",
        headers=admin_headers,
        json={"title": "Plain task title"},
    )
    await client.post(
        f"/api/projects/{project_id}/tasks",
        headers=admin_headers,
        json={"title": "100% test_coverage target"},
    )

    pct = await client.get(
        f"/api/projects/{project_id}/tasks?q=%25", headers=admin_headers
    )
    assert pct.status_code == 200
    assert [t["title"] for t in pct.json()["items"]] == ["100% test_coverage target"]

    underscore = await client.get(
        f"/api/projects/{project_id}/tasks?q=_", headers=admin_headers
    )
    assert underscore.status_code == 200
    assert [t["title"] for t in underscore.json()["items"]] == [
        "100% test_coverage target"
    ]


