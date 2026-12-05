from unittest.mock import AsyncMock, Mock

import pytest
from backend.modules.courses.registrar import schedule_sync_job


@pytest.fixture
def job(monkeypatch):
    fall = {"id": "fall-1", "term_id": "825"}
    previous_spring = {"id": "spring-old", "term_id": "826"}
    spring = {"id": "spring-1", "term_id": "826"}
    state = ([fall, previous_spring], 123)

    def read(*args, **kwargs):
        return state

    def store(client, bucket, rows, *, if_generation_match, **kwargs):
        nonlocal state
        assert if_generation_match == state[1]
        state = (rows, state[1] + 1)

    monkeypatch.setenv("BUCKET_NAME", "test-bucket")
    monkeypatch.setattr(schedule_sync_job.storage, "Client", Mock())
    monkeypatch.setattr(
        schedule_sync_job, "download_schedule_meta", Mock(return_value={"term_id": "826"})
    )
    monkeypatch.setattr(
        schedule_sync_job,
        "discover_latest_term",
        AsyncMock(return_value={"label": "Spring 2027", "termid": "826"}),
    )
    parse = AsyncMock(return_value=[spring])
    upload = Mock(side_effect=store)
    download = Mock(side_effect=read)
    monkeypatch.setattr(schedule_sync_job, "build_schedule_documents", parse)
    monkeypatch.setattr(schedule_sync_job, "upload_schedule_catalog", upload)
    monkeypatch.setattr(schedule_sync_job, "read_schedule_catalog", download)
    return fall, spring, parse, upload, download


@pytest.mark.asyncio
async def test_job_replaces_only_discovered_term_on_each_run(job):
    fall, spring, _, upload, _ = job
    assert await schedule_sync_job.run() == 1
    assert await schedule_sync_job.run() == 1
    assert [call.args[2] for call in upload.call_args_list] == [[fall, spring], [fall, spring]]
    assert [call.kwargs["if_generation_match"] for call in upload.call_args_list] == [123, 124]


@pytest.mark.asyncio
async def test_job_does_not_overwrite_on_empty_source(job):
    _, _, parse, upload, _ = job
    parse.return_value = []
    assert await schedule_sync_job.run() == 0
    upload.assert_not_called()


@pytest.mark.asyncio
async def test_job_does_not_overwrite_unreadable_catalog(job):
    _, _, _, upload, download = job
    download.side_effect = ValueError("Invalid catalog JSON")
    with pytest.raises(ValueError, match="Invalid catalog"):
        await schedule_sync_job.run()
    upload.assert_not_called()
