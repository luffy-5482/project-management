import io
import uuid
from datetime import datetime, timedelta, timezone

from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.activity_log import ActivityLog

PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
    b"\x00\x00\x00\nIDATx\x9cc`\x00\x00\x00\x02\x00\x01\xe2!\xbc3"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)
PDF_BYTES = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


async def test_rbac_view_isolation_across_projects_tasks_dashboard_and_profiles(
    client: AsyncClient, admin_user, member_user, second_member_user
):
    _, _, admin_h = admin_user
    bob, _, bob_h = member_user
    charlie, _, charlie_h = second_member_user

    # Admin creates two separate projects: A (Bob assigned) and B (Charlie assigned).
    proj_a = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Project Alpha"})
    ).json()
    proj_b = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Project Secret Beta"})
    ).json()

    task_a = (
        await client.post(
            f"/api/projects/{proj_a['id']}/tasks",
            headers=admin_h,
            json={"title": "Alpha task for Bob", "assignee_id": str(bob.id)},
        )
    ).json()
    task_b = (
        await client.post(
            f"/api/projects/{proj_b['id']}/tasks",
            headers=admin_h,
            json={"title": "Secret Beta task for Charlie", "assignee_id": str(charlie.id)},
        )
    ).json()

    # Bob ONLY sees Project Alpha in list & dashboard — NOT Secret Beta!
    bob_projects = (await client.get("/api/projects", headers=bob_h)).json()
    assert [p["id"] for p in bob_projects["items"]] == [proj_a["id"]]

    bob_dash = (await client.get("/api/dashboard", headers=bob_h)).json()
    assert bob_dash["total_projects"] == 1
    assert bob_dash["total_tasks"] == 1
    assert [p["id"] for p in bob_dash["project_progress"]] == [proj_a["id"]]

    # Direct view access to Project Secret Beta & its tasks returns 403!
    assert (await client.get(f"/api/projects/{proj_b['id']}", headers=bob_h)).status_code == 403
    assert (
        await client.get(f"/api/projects/{proj_b['id']}/tasks", headers=bob_h)
    ).status_code == 403
    assert (await client.get(f"/api/tasks/{task_b['id']}", headers=bob_h)).status_code == 403

    # Bob viewing Charlie's profile does NOT leak Charlie's Secret Beta task!
    charlie_prof_for_bob = (
        await client.get(f"/api/users/{charlie.id}", headers=bob_h)
    ).json()
    assert charlie_prof_for_bob["task_summary"]["total_assigned"] == 0
    assert charlie_prof_for_bob["assigned_tasks"] == []

    # Admin sees BOTH projects and tasks!
    admin_projects = (await client.get("/api/projects", headers=admin_h)).json()
    assert admin_projects["total"] == 2
    assert (await client.get(f"/api/tasks/{task_a['id']}", headers=bob_h)).status_code == 200
    assert (await client.get(f"/api/tasks/{task_b['id']}", headers=charlie_h)).status_code == 200

    # Admin can explicitly add Bob to Beta and then remove him.
    add_res = await client.post(
        f"/api/projects/{proj_b['id']}/members",
        headers=admin_h,
        json={"employee_id": str(bob.id)},
    )
    assert add_res.status_code == 201
    assert (await client.get(f"/api/projects/{proj_b['id']}", headers=bob_h)).status_code == 200

    rem_res = await client.delete(
        f"/api/projects/{proj_b['id']}/members/{bob.id}",
        headers=admin_h,
    )
    assert rem_res.status_code == 204
    assert (await client.get(f"/api/projects/{proj_b['id']}", headers=bob_h)).status_code == 403


async def test_kanban_move_persists_position_and_enforces_rbac(
    client: AsyncClient, admin_user, member_user, second_member_user
):
    _, _, admin_h = admin_user
    bob, _, bob_h = member_user
    charlie, _, charlie_h = second_member_user

    proj = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Kanban Proj"})
    ).json()
    t1 = (
        await client.post(
            f"/api/projects/{proj['id']}/tasks",
            headers=admin_h,
            json={"title": "Task 1", "assignee_id": str(bob.id), "status": "todo"},
        )
    ).json()
    t2 = (
        await client.post(
            f"/api/projects/{proj['id']}/tasks",
            headers=admin_h,
            json={"title": "Task 2", "assignee_id": str(charlie.id), "status": "todo"},
        )
    ).json()

    # Charlie cannot move Bob's task (403)
    assert (
        await client.patch(
            f"/api/tasks/{t1['id']}/move",
            headers=charlie_h,
            json={"status": "in_progress", "position": 0},
        )
    ).status_code == 403

    # Bob moves his own task to in_review at position 0 -> triggers notification for admin
    moved = await client.patch(
        f"/api/tasks/{t1['id']}/move",
        headers=bob_h,
        json={"status": "in_review", "position": 0},
    )
    assert moved.status_code == 200
    assert moved.json()["status"] == "in_review"
    assert moved.json()["position"] == 0

    # Admin verifies remaining todo task re-sequenced to 0
    todos = (
        await client.get(
            f"/api/projects/{proj['id']}/tasks?status=todo&sort_by=position&sort_dir=asc",
            headers=admin_h,
        )
    ).json()["items"]
    assert [t["id"] for t in todos] == [t2["id"]]
    assert todos[0]["position"] == 0

    # Admin got notification about status change
    admin_notifs = (await client.get("/api/notifications", headers=admin_h)).json()
    assert any(n["type"] == "task_status_changed" for n in admin_notifs["items"])


async def test_project_archive_and_restore_blocks_writes(
    client: AsyncClient, admin_user, member_user
):
    _, _, admin_h = admin_user
    bob, _, bob_h = member_user

    proj = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Archive Me"})
    ).json()
    task = (
        await client.post(
            f"/api/projects/{proj['id']}/tasks",
            headers=admin_h,
            json={"title": "Existing Task", "assignee_id": str(bob.id)},
        )
    ).json()

    # Member cannot archive
    assert (
        await client.post(f"/api/projects/{proj['id']}/archive", headers=bob_h)
    ).status_code == 403

    # Admin archives
    arch = await client.post(f"/api/projects/{proj['id']}/archive", headers=admin_h)
    assert arch.status_code == 200
    assert arch.json()["is_archived"] is True
    assert arch.json()["archived_at"] is not None
    assert arch.json()["archived_by_name"] == "Alice Admin"

    # Hidden from active list, visible in archived list
    assert (await client.get("/api/projects", headers=admin_h)).json()["total"] == 0
    archived_list = (
        await client.get("/api/projects?archived=true", headers=admin_h)
    ).json()
    assert archived_list["total"] == 1

    # Writes are blocked while archived (new task, edit task, move task, raise issue)
    assert (
        await client.post(
            f"/api/projects/{proj['id']}/tasks",
            headers=admin_h,
            json={"title": "Blocked task"},
        )
    ).status_code == 400
    assert (
        await client.patch(
            f"/api/tasks/{task['id']}",
            headers=bob_h,
            json={"status": "completed"},
        )
    ).status_code == 400
    assert (
        await client.post(
            f"/api/projects/{proj['id']}/issues",
            headers=bob_h,
            json={"title": "Blocked issue"},
        )
    ).status_code == 400

    # Existing tasks remain readable while archived
    assert (await client.get(f"/api/tasks/{task['id']}", headers=bob_h)).status_code == 200

    # Restore re-enables active listing and writes
    rest = await client.post(f"/api/projects/{proj['id']}/restore", headers=admin_h)
    assert rest.status_code == 200
    assert rest.json()["is_archived"] is False
    assert (await client.get("/api/projects", headers=admin_h)).json()["total"] == 1
    assert (
        await client.patch(
            f"/api/tasks/{task['id']}",
            headers=bob_h,
            json={"status": "completed"},
        )
    ).status_code == 200


async def test_attachments_magic_bytes_download_rbac_and_delete(
    client: AsyncClient, admin_user, member_user, second_member_user
):
    _, _, admin_h = admin_user
    bob, _, bob_h = member_user
    charlie, _, charlie_h = second_member_user

    proj = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Files Proj"})
    ).json()
    await client.post(
        f"/api/projects/{proj['id']}/members",
        headers=admin_h,
        json={"employee_id": str(bob.id)},
    )

    # Spoofed executable claiming to be image/png must be REJECTED by magic bytes!
    fake_png = await client.post(
        f"/api/projects/{proj['id']}/attachments",
        headers=bob_h,
        files={"file": ("malware.png", io.BytesIO(b"MZfake-exe-content"), "image/png")},
    )
    assert fake_png.status_code == 400

    # Real PNG & real PDF upload succeed!
    png_up = await client.post(
        f"/api/projects/{proj['id']}/attachments",
        headers=bob_h,
        files={"file": ("diagram.png", io.BytesIO(PNG_BYTES), "application/octet-stream")},
    )
    assert png_up.status_code == 201
    png_att = png_up.json()
    assert png_att["mime_type"] == "image/png"
    assert png_att["is_image"] is True

    pdf_up = await client.post(
        f"/api/projects/{proj['id']}/attachments",
        headers=admin_h,
        files={"file": ("spec.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
    )
    assert pdf_up.status_code == 201
    assert pdf_up.json()["mime_type"] == "application/pdf"
    assert pdf_up.json()["is_image"] is False

    # Non-member Charlie cannot list or download attachments (403)!
    assert (
        await client.get(f"/api/projects/{proj['id']}/attachments", headers=charlie_h)
    ).status_code == 403
    assert (
        await client.get(f"/api/attachments/{png_att['id']}/download", headers=charlie_h)
    ).status_code == 403

    # Member Bob can download with nosniff header
    dl = await client.get(
        f"/api/attachments/{png_att['id']}/download", headers=bob_h
    )
    assert dl.status_code == 200
    assert dl.headers.get("x-content-type-options") == "nosniff"
    assert dl.content == PNG_BYTES

    # Bob cannot delete Admin's upload, can delete his own
    assert (
        await client.delete(f"/api/attachments/{pdf_up.json()['id']}", headers=bob_h)
    ).status_code == 403
    assert (
        await client.delete(f"/api/attachments/{png_att['id']}", headers=bob_h)
    ).status_code == 204


async def test_issues_lifecycle_comments_mentions_and_private_notifications(
    client: AsyncClient, admin_user, member_user, second_member_user
):
    _, _, admin_h = admin_user
    bob, _, bob_h = member_user
    charlie, _, charlie_h = second_member_user

    proj = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Issues Proj"})
    ).json()
    task = (
        await client.post(
            f"/api/projects/{proj['id']}/tasks",
            headers=admin_h,
            json={"title": "Auth endpoint", "assignee_id": str(bob.id)},
        )
    ).json()

    # Non-member Charlie cannot raise or view issues in this project!
    assert (
        await client.post(
            f"/api/projects/{proj['id']}/issues",
            headers=charlie_h,
            json={"title": "Unauthorized issue"},
        )
    ).status_code == 403

    # Bob raises a critical issue linked to the task
    issue_res = await client.post(
        f"/api/projects/{proj['id']}/issues",
        headers=bob_h,
        json={
            "title": "Token refresh race condition",
            "description": "Occurs under concurrent requests",
            "task_id": task["id"],
            "severity": "critical",
        },
    )
    assert issue_res.status_code == 201
    issue_id = issue_res.json()["id"]
    assert issue_res.json()["status"] == "open"
    assert issue_res.json()["task_title"] == "Auth endpoint"

    # Admin resolves then reopens issue
    resolved = await client.patch(
        f"/api/issues/{issue_id}",
        headers=admin_h,
        json={"status": "resolved", "assignee_id": str(bob.id)},
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"

    reopened = await client.post(f"/api/issues/{issue_id}/reopen", headers=bob_h)
    assert reopened.status_code == 200
    assert reopened.json()["status"] == "open"

    # Admin adds comment mentioning @bob (by first name) -> creates mention notification!
    comment_res = await client.post(
        f"/api/issues/{issue_id}/comments",
        headers=admin_h,
        json={"body": "Hey @Bob please verify this fix."},
    )
    assert comment_res.status_code == 201

    # Issue activity history recorded everything
    activity = (
        await client.get(f"/api/issues/{issue_id}/activity", headers=bob_h)
    ).json()
    actions = {a["action"] for a in activity}
    assert {"issue.created", "issue.reassigned", "issue.reopened", "issue.commented"} <= actions

    # Bob has mention notification; Charlie CANNOT mark Bob's notification read!
    bob_notifs = (await client.get("/api/notifications", headers=bob_h)).json()
    assert any(n["type"] == "comment_mention" for n in bob_notifs["items"])
    assert bob_notifs["unread_count"] >= 1
    first_notif_id = bob_notifs["items"][0]["id"]

    assert (
        await client.patch(f"/api/notifications/{first_notif_id}/read", headers=charlie_h)
    ).status_code == 403

    # Bob marks one read, then mark all read
    assert (
        await client.patch(f"/api/notifications/{first_notif_id}/read", headers=bob_h)
    ).status_code == 200
    all_read = await client.post("/api/notifications/read-all", headers=bob_h)
    assert all_read.status_code == 200
    assert all_read.json()["unread_count"] == 0

    # Nonexistent notification id returns 404
    assert (
        await client.patch(f"/api/notifications/{uuid.uuid4()}/read", headers=bob_h)
    ).status_code == 404


async def test_issue_attachments_upload_list_download_rbac(
    client: AsyncClient, admin_user, member_user, second_member_user
):
    _, _, admin_h = admin_user
    bob, _, bob_h = member_user
    _, _, charlie_h = second_member_user

    proj = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Issue Files"})
    ).json()
    await client.post(
        f"/api/projects/{proj['id']}/members",
        headers=admin_h,
        json={"employee_id": str(bob.id)},
    )
    issue = (
        await client.post(
            f"/api/projects/{proj['id']}/issues",
            headers=bob_h,
            json={"title": "UI alignment bug", "severity": "medium"},
        )
    ).json()

    # Non-member cannot upload or list issue attachments
    assert (
        await client.get(f"/api/issues/{issue['id']}/attachments", headers=charlie_h)
    ).status_code == 403
    assert (
        await client.post(
            f"/api/issues/{issue['id']}/attachments",
            headers=charlie_h,
            files={"file": ("shot.png", io.BytesIO(PNG_BYTES), "image/png")},
        )
    ).status_code == 403

    # Member uploads PNG to issue
    up = await client.post(
        f"/api/issues/{issue['id']}/attachments",
        headers=bob_h,
        files={"file": ("screenshot.png", io.BytesIO(PNG_BYTES), "image/png")},
    )
    assert up.status_code == 201
    att = up.json()
    assert att["issue_id"] == issue["id"]
    assert att["mime_type"] == "image/png"

    # Listed under issue attachments and activity history
    listed = (
        await client.get(f"/api/issues/{issue['id']}/attachments", headers=admin_h)
    ).json()
    assert listed["total"] == 1
    assert listed["items"][0]["id"] == att["id"]

    activity = (
        await client.get(f"/api/issues/{issue['id']}/activity", headers=admin_h)
    ).json()
    assert any(a["action"] == "attachment.uploaded" for a in activity)

    # Delete removes it
    assert (
        await client.delete(f"/api/attachments/{att['id']}", headers=bob_h)
    ).status_code == 204
    assert (
        await client.get(f"/api/issues/{issue['id']}/attachments", headers=admin_h)
    ).json()["total"] == 0


async def test_profile_avatar_upload_serve_and_delete(
    client: AsyncClient, member_user
):
    bob, _, bob_h = member_user

    # Reject non-image spoofed file
    bad = await client.post(
        "/api/users/me/avatar",
        headers=bob_h,
        files={"file": ("fake.png", io.BytesIO(PDF_BYTES), "image/png")},
    )
    assert bad.status_code == 400

    # Upload real PNG avatar
    up = await client.post(
        "/api/users/me/avatar",
        headers=bob_h,
        files={"file": ("me.png", io.BytesIO(PNG_BYTES), "image/png")},
    )
    assert up.status_code == 200
    avatar_url = up.json()["avatar_url"]
    assert avatar_url is not None
    assert avatar_url.startswith(f"/api/users/{bob.id}/avatar")

    # Serve avatar with nosniff header
    img = await client.get(avatar_url)
    assert img.status_code == 200
    assert img.headers.get("content-type") == "image/png"
    assert img.headers.get("x-content-type-options") == "nosniff"
    assert img.content == PNG_BYTES

    # Delete clears avatar_url and returns 404 on fetch
    cleared = await client.delete("/api/users/me/avatar", headers=bob_h)
    assert cleared.status_code == 200
    assert cleared.json()["avatar_url"] is None
    assert (await client.get(f"/api/users/{bob.id}/avatar")).status_code == 404


async def test_role_scoped_logs_and_notification_read_unread_tracking(
    client: AsyncClient, admin_user, member_user, second_member_user
):
    _, _, admin_h = admin_user
    bob, _, bob_h = member_user
    charlie, _, charlie_h = second_member_user

    proj_a = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Alpha Logs"})
    ).json()
    proj_b = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Hidden Beta Logs"})
    ).json()

    await client.post(
        f"/api/projects/{proj_a['id']}/tasks",
        headers=admin_h,
        json={"title": "Bob task", "assignee_id": str(bob.id)},
    )
    await client.post(
        f"/api/projects/{proj_b['id']}/tasks",
        headers=admin_h,
        json={"title": "Charlie secret task", "assignee_id": str(charlie.id)},
    )

    # Admin sees logs from both Alpha and Hidden Beta.
    admin_logs = (await client.get("/api/logs", headers=admin_h)).json()
    admin_projects = {row["project_id"] for row in admin_logs["items"] if row["project_id"]}
    assert {proj_a["id"], proj_b["id"]} <= admin_projects

    # Bob sees ONLY Alpha logs, NEVER Hidden Beta logs!
    bob_logs = (await client.get("/api/logs", headers=bob_h)).json()
    bob_projects = {row["project_id"] for row in bob_logs["items"] if row["project_id"]}
    assert proj_b["id"] not in bob_projects
    assert proj_a["id"] in bob_projects

    # Filtering logs directly by an inaccessible project returns 403.
    assert (
        await client.get(f"/api/logs?project_id={proj_b['id']}", headers=bob_h)
    ).status_code == 403

    # Notification read/unread toggle and status filter.
    unread_list = (
        await client.get("/api/notifications?status=unread", headers=bob_h)
    ).json()
    assert unread_list["unread_count"] >= 1
    nid = unread_list["items"][0]["id"]

    marked_read = await client.patch(f"/api/notifications/{nid}/read", headers=bob_h)
    assert marked_read.status_code == 200
    assert marked_read.json()["is_read"] is True
    assert marked_read.json()["read_at"] is not None

    read_list = (
        await client.get("/api/notifications?status=read", headers=bob_h)
    ).json()
    assert any(n["id"] == nid for n in read_list["items"])

    # Charlie cannot mark Bob's notification unread (403).
    assert (
        await client.patch(f"/api/notifications/{nid}/unread", headers=charlie_h)
    ).status_code == 403

    marked_unread = await client.patch(f"/api/notifications/{nid}/unread", headers=bob_h)
    assert marked_unread.status_code == 200
    assert marked_unread.json()["is_read"] is False
    assert marked_unread.json()["read_at"] is None


async def test_logs_cleanup_admin_only_and_respects_retention(
    client: AsyncClient, db_session: AsyncSession, admin_user, member_user
):
    _, _, admin_h = admin_user
    _, _, bob_h = member_user

    # Create two projects so activity logs exist
    p_old = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Old Log Proj"})
    ).json()
    p_new = (
        await client.post("/api/projects", headers=admin_h, json={"name": "New Log Proj"})
    ).json()

    # Backdate the first project's activity log to 120 days ago
    old_ts = datetime.now(timezone.utc) - timedelta(days=120)
    await db_session.execute(
        update(ActivityLog)
        .where(ActivityLog.project_id == uuid.UUID(p_old["id"]))
        .values(created_at=old_ts)
    )
    await db_session.commit()

    # Member must receive 403
    assert (
        await client.post("/api/logs/cleanup?older_than_days=90", headers=bob_h)
    ).status_code == 403

    # Admin purges logs older than 90 days
    res = await client.post("/api/logs/cleanup?older_than_days=90", headers=admin_h)
    assert res.status_code == 200
    body = res.json()
    assert body["deleted_count"] == 1
    assert body["older_than_days"] == 90

    # Verify old log is deleted, new log remains, and cleanup audit row was recorded
    logs = (await client.get("/api/logs?limit=50", headers=admin_h)).json()["items"]
    assert all(row["project_id"] != p_old["id"] for row in logs)
    assert any(row["project_id"] == p_new["id"] for row in logs)
    assert any(row["action"] == "logs.cleaned_up" for row in logs)


async def test_sync_refresh_bypasses_cache_and_updates_unread_count(
    client: AsyncClient, admin_user, member_user
):
    _, _, admin_h = admin_user
    bob, _, bob_h = member_user

    # Populate dashboard cache
    dash1 = (await client.get("/api/dashboard", headers=admin_h)).json()
    assert dash1["total_projects"] == 0

    proj = (
        await client.post("/api/projects", headers=admin_h, json={"name": "Sync Proj"})
    ).json()
    await client.post(
        f"/api/projects/{proj['id']}/tasks",
        headers=admin_h,
        json={"title": "Notify Bob", "assignee_id": str(bob.id)},
    )

    # Explicit refresh=true returns fresh counts from DB
    dash2 = (await client.get("/api/dashboard?refresh=true", headers=admin_h)).json()
    assert dash2["total_projects"] == 1
    assert dash2["total_tasks"] == 1

    # Bob's unread count reflects the assignment immediately
    unread = (await client.get("/api/notifications/unread-count", headers=bob_h)).json()
    assert unread["unread_count"] >= 1

    # Projects list/detail refresh=true return fresh data
    plist = (await client.get("/api/projects?refresh=true", headers=admin_h)).json()
    assert plist["total"] == 1
    pdetail = (
        await client.get(f"/api/projects/{proj['id']}?refresh=true", headers=admin_h)
    ).json()
    assert pdetail["total_tasks"] == 1


async def test_project_members_added_on_create_and_notified_immediately(
    client: AsyncClient, admin_user, member_user, second_member_user
):
    _, _, admin_h = admin_user
    bob, _, bob_h = member_user
    charlie, _, charlie_h = second_member_user

    # Admin creates a project WITH Bob included upfront and a clear brief.
    proj_res = await client.post(
        "/api/projects",
        headers=admin_h,
        json={
            "name": "Onboarding Portal",
            "description": "Build the self-serve onboarding guide for new hires.",
            "member_ids": [str(bob.id)],
        },
    )
    assert proj_res.status_code == 201
    proj = proj_res.json()
    assert proj["member_count"] == 2  # Admin + Bob

    # Bob can view the project immediately AND already has a notification with the brief!
    bob_proj = await client.get(f"/api/projects/{proj['id']}", headers=bob_h)
    assert bob_proj.status_code == 200
    bob_notifs = (await client.get("/api/notifications", headers=bob_h)).json()
    added_notifs = [
        n for n in bob_notifs["items"] if n["type"] == "project_member_added"
    ]
    assert len(added_notifs) == 1
    assert "self-serve onboarding guide" in added_notifs[0]["message"]

    # Adding Charlie later notifies Charlie once (re-adding does not duplicate).
    assert (
        await client.post(
            f"/api/projects/{proj['id']}/members",
            headers=admin_h,
            json={"employee_id": str(charlie.id)},
        )
    ).status_code == 201
    assert (
        await client.post(
            f"/api/projects/{proj['id']}/members",
            headers=admin_h,
            json={"employee_id": str(charlie.id)},
        )
    ).status_code == 201

    charlie_notifs = (await client.get("/api/notifications", headers=charlie_h)).json()
    charlie_added = [
        n for n in charlie_notifs["items"] if n["type"] == "project_member_added"
    ]
    assert len(charlie_added) == 1
    assert charlie_added[0]["project_id"] == proj["id"]



