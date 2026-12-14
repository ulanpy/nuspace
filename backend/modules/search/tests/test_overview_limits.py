"""Exercise the Redis admission rules and their HTTP integration."""

import asyncio
from uuid import uuid4

import pytest
from backend.modules.search.api import search_overview
from backend.modules.search.overview_agent.limits import RATE_LIMIT, OverviewLimiter
from fastapi import Request, Response
from redis.asyncio import Redis
from redis.exceptions import ConnectionError


@pytest.mark.asyncio
async def test_atomic_limits_and_lease_ownership(app):
    redis: Redis = app.state.redis
    limiter = OverviewLimiter(redis)
    sub = str(uuid4())
    first, second = await asyncio.gather(limiter.acquire(sub), limiter.acquire(sub))
    leases = [lease for lease, _ in (first, second) if lease is not None]
    assert len(leases) == 1
    lease = leases[0]
    await redis.set(lease.key, "new-owner", ex=60)
    await limiter.release(lease)
    assert await redis.get(lease.key) == "new-owner"
    await redis.delete(lease.key)
    for _ in range(RATE_LIMIT - 1):
        lease, _ = await limiter.acquire(sub)
        assert lease is not None
        await limiter.release(lease)
    denied, retry = await limiter.acquire(sub)
    assert denied is None and 0 < retry <= 60
    other, _ = await limiter.acquire(str(uuid4()))
    assert other is not None
    await limiter.release(other)


@pytest.mark.asyncio
@pytest.mark.parametrize("accept", ["application/json", "text/event-stream"])
async def test_active_overview_is_rejected_before_stream(app, member, accept):
    limiter = OverviewLimiter(app.state.redis)
    lease, _ = await limiter.acquire(member.sub)
    assert lease is not None
    try:
        response = await member.client.get(
            "/api/search/overview", params={"q": "test"}, headers={"Accept": accept}
        )
        assert response.status_code == 429
        assert int(response.headers["retry-after"]) > 0
        assert not response.headers.get("content-type", "").startswith("text/event-stream")
    finally:
        await limiter.release(lease)


@pytest.mark.asyncio
async def test_redis_failure_does_not_start_overview(app, member, monkeypatch):
    async def unavailable(*args, **kwargs):
        raise ConnectionError("unavailable")

    monkeypatch.setattr(app.state.redis, "eval", unavailable)
    response = await member.client.get("/api/search/overview", params={"q": "test"})
    assert response.status_code == 503


@pytest.mark.asyncio
async def test_stream_disconnect_releases_the_slot(app):
    sub = str(uuid4())
    request = Request({"type": "http", "headers": [(b"accept", b"text/event-stream")], "app": app})
    response = await search_overview(
        request, Response(), ({"sub": sub}, {}), None, None, "question", None, None
    )
    stream = response.body_iterator
    assert await anext(stream) == ": connected\n\n"
    await stream.aclose()
    limiter = OverviewLimiter(app.state.redis)
    lease, _ = await limiter.acquire(sub)
    assert lease is not None
    await limiter.release(lease)
