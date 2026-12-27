from httpx import AsyncClient
from redis.exceptions import ConnectionError as RedisConnectionError

from app.core import cache as cache_module


class _DownRedis:
    async def hget(self, *args, **kwargs):
        raise RedisConnectionError("Simulated Redis outage")

    async def delete(self, *args, **kwargs):
        raise RedisConnectionError("Simulated Redis outage")

    async def ping(self):
        raise RedisConnectionError("Simulated Redis outage")

    def pipeline(self):
        raise RedisConnectionError("Simulated Redis outage")


async def test_app_works_gracefully_when_redis_is_down(
    client: AsyncClient, admin_user, monkeypatch
):
    """When Redis is unreachable, login, reads, writes, dashboard, and health
    all fall through to PostgreSQL without crashing.
    """
    monkeypatch.setattr(cache_module, "redis", _DownRedis())

    # Health endpoint stays 200 with redis marked degraded.
    health = await client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["database"] == "ok"
    assert health.json()["redis"] == "degraded"

    # Login still succeeds (rate limit fails open when Redis is down).
    emp, password, _ = admin_user
    login_resp = await client.post(
        "/api/auth/login",
        json={"email": emp.email, "password": password},
    )
    assert login_resp.status_code == 200
    headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    # Project create/list/get and dashboard all work cleanly against PostgreSQL.
    proj_resp = await client.post(
        "/api/projects",
        headers=headers,
        json={"name": "Resilience Check", "description": "No Redis required"},
    )
    assert proj_resp.status_code == 201
    project_id = proj_resp.json()["id"]

    list_resp = await client.get("/api/projects", headers=headers)
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 1

    get_resp = await client.get(f"/api/projects/{project_id}", headers=headers)
    assert get_resp.status_code == 200
    assert get_resp.json()["name"] == "Resilience Check"

    dash_resp = await client.get("/api/dashboard", headers=headers)
    assert dash_resp.status_code == 200
    assert dash_resp.json()["total_projects"] == 1
