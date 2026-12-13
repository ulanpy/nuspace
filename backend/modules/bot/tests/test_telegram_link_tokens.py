import os
from unittest.mock import AsyncMock, MagicMock

import pytest
from backend.modules.bot.services.link import TelegramLinkService
from backend.modules.bot.utils.telegram_link_tokens import (
    TELEGRAM_LINK_TOKEN_TTL_SECONDS,
    consume_telegram_link_token,
    issue_telegram_link_token,
)
from redis.asyncio import Redis


@pytest.mark.parametrize("confirm", [True, False])
@pytest.mark.asyncio
async def test_confirmation_and_cancellation_consume_token(confirm: bool) -> None:
    redis = MagicMock()
    redis.getdel = AsyncMock(side_effect=[b"account-sub", None])
    repo = MagicMock()
    repo.link_telegram_id = AsyncMock()
    uow = MagicMock()
    uow.__aenter__ = AsyncMock()
    uow.__aexit__ = AsyncMock()
    uow.get_repo.return_value = repo
    service = TelegramLinkService(uow, redis)

    assert await service.confirm_link("token", 123, confirm=confirm) is confirm
    assert not await service.confirm_link("token", 123, confirm=True)
    if confirm:
        repo.link_telegram_id.assert_awaited_once_with("account-sub", 123)
    else:
        repo.link_telegram_id.assert_not_awaited()


@pytest.mark.asyncio
async def test_link_token_against_redis() -> None:
    url = os.environ.get("NUSPACE_TEST_REDIS_URL")
    if not url:
        pytest.skip("Set NUSPACE_TEST_REDIS_URL to run the Redis integration test")
    redis = Redis.from_url(url)
    token = None
    try:
        token = await issue_telegram_link_token(redis, sub="test-user")
        key = f"telegram-link:{token}"
        assert 0 < await redis.ttl(key) <= TELEGRAM_LINK_TOKEN_TTL_SECONDS
        assert await consume_telegram_link_token(redis, token=token) == "test-user"
        assert await consume_telegram_link_token(redis, token=token) is None
    finally:
        if token:
            await redis.delete(f"telegram-link:{token}")
        await redis.aclose()
