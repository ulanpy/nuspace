import pytest
from backend.modules.courses.degree_audit import worker
from backend.modules.courses.degree_audit.schemas import AuditResponse


def _input_payload():
    return {
        "year": "2025",
        "majors": ["Computer Science"],
        "minors": [],
        "tc_mappings": [],
        "requirements": {"majors": {"Computer Science": []}, "minors": {}},
    }


@pytest.mark.asyncio
async def test_worker_success_writes_result_and_callbacks(monkeypatch) -> None:
    uploads = []
    callbacks = []
    deletes = []

    async def download(storage_client, bucket_name, job_id):
        return _input_payload(), b"%PDF-1.4"

    async def upload(storage_client, bucket_name, job_id, payload):
        uploads.append((job_id, payload))

    async def delete(storage_client, bucket_name, job_id):
        deletes.append(job_id)

    async def callback(job_id, action):
        callbacks.append((job_id, action))

    def audits(*args, **kwargs):
        return AuditResponse(year="2025", majors=["Computer Science"], minors=[], audits=[])

    monkeypatch.setattr(worker, "_storage_client", lambda: object())
    monkeypatch.setattr(worker, "_bucket_name", lambda: "degree-audit-tmp")
    monkeypatch.setattr(worker, "download_job_input", download)
    monkeypatch.setattr(worker, "upload_job_result", upload)
    monkeypatch.setattr(worker, "delete_job_artifacts", delete)
    monkeypatch.setattr(worker, "_post_callback", callback)
    monkeypatch.setattr(worker, "parse_transcript_bytes", lambda _: object())
    monkeypatch.setattr(worker, "run_audits_from_snapshot", audits)
    monkeypatch.setattr(worker, "apply_tc_mappings", lambda transcript, mappings: (transcript, []))

    result = await worker.process_task("job-1")

    assert result == {"job_id": "job-1", "status": "succeeded"}
    assert uploads[0][0] == "job-1"
    assert uploads[0][1]["status"] == "succeeded"
    assert callbacks == [("job-1", "started"), ("job-1", "complete")]
    assert deletes == ["job-1"]


@pytest.mark.asyncio
async def test_worker_reports_invalid_pdf_as_permanent_failure(monkeypatch) -> None:
    uploads = []
    callbacks = []
    deletes = []

    async def download(storage_client, bucket_name, job_id):
        return _input_payload(), b"not a pdf"

    async def upload(storage_client, bucket_name, job_id, payload):
        uploads.append((job_id, payload))

    async def delete(storage_client, bucket_name, job_id):
        deletes.append(job_id)

    async def callback(job_id, action):
        callbacks.append((job_id, action))

    def fail_parse(_):
        raise ValueError("bad pdf")

    monkeypatch.setattr(worker, "_storage_client", lambda: object())
    monkeypatch.setattr(worker, "_bucket_name", lambda: "degree-audit-tmp")
    monkeypatch.setattr(worker, "download_job_input", download)
    monkeypatch.setattr(worker, "upload_job_result", upload)
    monkeypatch.setattr(worker, "delete_job_artifacts", delete)
    monkeypatch.setattr(worker, "_post_callback", callback)
    monkeypatch.setattr(worker, "parse_transcript_bytes", fail_parse)

    result = await worker.process_task("job-1")

    assert result == {"job_id": "job-1", "status": "failed"}
    assert uploads[0][1] == {
        "job_id": "job-1",
        "status": "failed",
        "detail": "invalid_transcript_pdf",
    }
    assert callbacks == [("job-1", "started"), ("job-1", "complete")]
    assert deletes == ["job-1"]
