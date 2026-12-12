import json
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, Mock

import httpx
import pytest
from backend.modules.courses.registrar import schedule_status


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("term", "age_minutes", "expected_syncing"),
    [("826", 2, True), ("826", 65, False), ("825", 2, False)],
)
async def test_status_uses_indexed_timestamp_and_current_term_activity(
    monkeypatch, term, age_minutes, expected_syncing
):
    now = datetime.now(timezone.utc)
    last_synced = now - timedelta(minutes=80)
    activity = Mock(return_value={"started_at": (now - timedelta(minutes=age_minutes)).isoformat()})
    monkeypatch.setattr(schedule_status, "download_schedule_meta", activity)

    def search(request: httpx.Request) -> httpx.Response:
        assert json.loads(request.content)["filter"] == [f'term_id = "{term}"']
        return httpx.Response(
            200, json={"hits": [{"registrar_synced_at": last_synced.isoformat()}]}
        )

    redis = AsyncMock()
    redis.get.return_value = None
    async with httpx.AsyncClient(
        base_url="http://index.test", transport=httpx.MockTransport(search)
    ) as client:
        status = await schedule_status.read_schedule_sync_status(
            term=term,
            active_term="826",
            local_snapshot=False,
            meilisearch=client,
            storage_client=Mock(),
            bucket_name="test-bucket",
            redis=redis,
        )

    assert status.last_synced_at == last_synced
    assert status.syncing is expected_syncing
    assert status.automatic is (term == "826")
    assert activity.called is (term == "826")


@pytest.mark.asyncio
async def test_local_fixture_is_not_an_automatic_sync():
    redis = AsyncMock()
    storage = Mock()
    meilisearch = AsyncMock()
    status = await schedule_status.read_schedule_sync_status(
        term="825",
        active_term="825",
        local_snapshot=True,
        meilisearch=meilisearch,
        storage_client=storage,
        bucket_name="test-bucket",
        redis=redis,
    )
    assert status.local_snapshot
    assert status.last_synced_at is not None
    assert not status.automatic
    assert not status.syncing
    redis.get.assert_not_awaited()
    meilisearch.post.assert_not_awaited()
    storage.bucket.assert_not_called()
