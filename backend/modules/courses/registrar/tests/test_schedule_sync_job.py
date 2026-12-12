from contextlib import nullcontext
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
    monkeypatch.setattr(schedule_sync_job, "track_schedule_sync", Mock(return_value=nullcontext()))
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
    for call in upload.call_args_list:
        assert call.args[2] == [
            fall,
            {**spring, "registrar_synced_at": call.kwargs["meta"]["synced_at"]},
        ]
    assert [call.kwargs["if_generation_match"] for call in upload.call_args_list] == [123, 124]


@pytest.mark.asyncio
async def test_job_keeps_two_latest_terms_when_a_new_term_arrives(job):
    _, _, parse, upload, _ = job
    summer = {"id": "summer-1", "term_id": "830"}
    schedule_sync_job.discover_latest_term.return_value = {
        "label": "Summer 2027",
        "termid": "830",
    }
    parse.return_value = [summer]

    assert await schedule_sync_job.run() == 1
    assert upload.call_args.args[2] == [
        {"id": "spring-old", "term_id": "826"},
        {**summer, "registrar_synced_at": upload.call_args.kwargs["meta"]["synced_at"]},
    ]
    assert upload.call_args.kwargs["meta"]["doc_count"] == 2


@pytest.mark.asyncio
async def test_job_preserves_catalog_when_registrar_reports_an_older_term(job, monkeypatch):
    fall, _, parse, upload, _ = job
    schedule_sync_job.discover_latest_term.return_value = {
        "label": "Fall 2026",
        "termid": fall["term_id"],
    }
    meta_upload = Mock()
    monkeypatch.setattr(schedule_sync_job, "upload_schedule_meta", meta_upload)

    assert await schedule_sync_job.run() == 0
    parse.assert_not_awaited()
    upload.assert_not_called()
    assert meta_upload.call_args.args[2]["term_id"] == "826"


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
