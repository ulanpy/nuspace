"""One-time Redis-backed capabilities for Telegram account linking."""

from __future__ import annotations

import secrets

from redis.asyncio import Redis

TELEGRAM_LINK_TOKEN_TTL_SECONDS = 600
_TOKEN_KEY_PREFIX = "telegram-link:"

def _token_key(token: str) -> str:
    return f"{_TOKEN_KEY_PREFIX}{token}"


async def issue_telegram_link_token(redis: Redis, *, sub: str) -> str:
    """Create a short-lived, opaque capability for linking ``sub`` to Telegram."""
    token = secrets.token_urlsafe(32)
    await redis.setex(
        _token_key(token),
        TELEGRAM_LINK_TOKEN_TTL_SECONDS,
        sub,
    )
    return token


async def telegram_link_token_exists(redis: Redis, *, token: str) -> bool:
    return bool(await redis.exists(_token_key(token)))


async def consume_telegram_link_token(
    redis: Redis,
    *,
    token: str,
) -> str | None:
    """Atomically consume a token, returning its target account at most once."""
    value = await redis.getdel(_token_key(token))
    if value is None:
        return None
    value = value.decode("utf-8") if isinstance(value, bytes) else str(value)
    # Links issued before deployment stored the confirmation number before sub.
    return value.split("\n", 1)[-1]
