"""Per-viewer rate and concurrency limits shared by all API workers."""

import asyncio
import hashlib
import secrets
from dataclasses import dataclass

from redis.asyncio import Redis
from redis.exceptions import RedisError

RATE_LIMIT = 10
WINDOW_SECONDS = 60
LEASE_SECONDS = 120
REDIS_TIMEOUT = 0.15

_ACQUIRE = """
if redis.call('EXISTS', KEYS[2]) == 1 then
    return {0, 1}
end
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
if count >= tonumber(ARGV[1]) then
    return {0, math.max(redis.call('TTL', KEYS[1]), 1)}
end
if count == 0 then
    redis.call('SET', KEYS[1], 1, 'EX', ARGV[2])
else
    redis.call('INCR', KEYS[1])
end
redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4])
return {1, 0}
"""

_RELEASE = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
end
return 0
"""


@dataclass(frozen=True)
class Lease:
    key: str
    token: str


class OverviewLimiter:
    def __init__(self, redis: Redis) -> None:
        self.redis = redis

    async def acquire(self, sub: str) -> tuple[Lease | None, int]:
        digest = hashlib.sha256(sub.encode()).hexdigest()
        # A shared hash tag also allows both keys to share a Redis Cluster slot.
        prefix = f"search:overview:{{{digest}}}"
        lease = Lease(f"{prefix}:active", secrets.token_hex(16))
        async with asyncio.timeout(REDIS_TIMEOUT):
            acquired, retry = await self.redis.eval(
                _ACQUIRE,
                2,
                f"{prefix}:rate",
                lease.key,
                RATE_LIMIT,
                WINDOW_SECONDS,
                lease.token,
                LEASE_SECONDS,
            )
        return (lease if acquired else None), int(retry)

    async def release(self, lease: Lease) -> None:
        try:
            async with asyncio.timeout(REDIS_TIMEOUT):
                await self.redis.eval(_RELEASE, 1, lease.key, lease.token)
        except (TimeoutError, RedisError):
            # A lost release cannot hold the slot indefinitely.
            pass
