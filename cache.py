import json
import logging
import os

from redis.asyncio import Redis
from redis.exceptions import RedisError

log = logging.getLogger(__name__)
redis = Redis.from_url(
    os.getenv("REDIS_URL", "redis://localhost:6379/0"),
    decode_responses=True,
    socket_timeout=0.2,
    socket_connect_timeout=0.2,
    max_connections=100,
)
TTL = 60


# Each key is a hash, so one DEL clears every page of projects:list.
async def cache_get(key: str, field: str = "_"):
    try:
        raw = await redis.hget(key, field)
        return json.loads(raw) if raw else None
    except RedisError:
        log.warning("cache read failed", exc_info=True)
        return None


async def cache_set(key: str, value, field: str = "_") -> None:
    try:
        async with redis.pipeline() as pipe:
            pipe.hset(key, field, json.dumps(value, default=str))
            pipe.expire(key, TTL, nx=True)  # Redis 7+
            await pipe.execute()
    except RedisError:
        log.warning("cache write failed", exc_info=True)


async def invalidate(*keys: str) -> None:
    """Call AFTER the database commit."""
    try:
        await redis.delete(*keys)
    except RedisError:
        log.warning("cache invalidation failed", exc_info=True)


async def too_many_attempts(key: str, limit: int = 5, window: int = 60) -> bool:
    """Login rate limit. Allows the request if Redis is down."""
    try:
        async with redis.pipeline() as pipe:
            pipe.incr(key)
            pipe.expire(key, window, nx=True)
            count, _ = await pipe.execute()
        return count > limit
    except RedisError:
        log.warning("rate limit check failed", exc_info=True)
        return False
