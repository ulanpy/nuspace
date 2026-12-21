import base64

import pytest
from backend.modules.courses.degree_audit import jobs as jobs_module
from backend.modules.courses.degree_audit.dependencies import (
    get_degree_audit_task_enqueuer,
    verify_degree_audit_worker_token,
)
from backend.modules.courses.degree_audit.schemas import AuditProgramResult, AuditResponse, TCCourse


class FakeEnqueuer:
    def __init__(self):
        self.enqueued: list[str] = []

    async def enqueue(self, job_id: str) -> None:
        self.enqueued.append(job_id)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "unmapped_tc_courses",
    [[], [TCCourse(code="23125c", title="Directed Study", credits=6.0)]],
)
async def test_pdf_job_http_round_trip(
    app, db, member, owner, monkeypatch, unmapped_tc_courses
) -> None:
    enqueuer = FakeEnqueuer()
    uploads = []
    deletes = []
    result_holder: dict[str, dict] = {}

    async def upload_job_bundle(storage_client, bucket_name, job_id, input_payload, pdf):
        uploads.append((job_id, input_payload, pdf))

    async def delete_job_artifacts(storage_client, bucket_name, job_id):
        deletes.append(job_id)

    async def download_job_result(storage_client, bucket_name, job_id):
        return result_holder[job_id]

    monkeypatch.setattr(jobs_module, "upload_job_bundle", upload_job_bundle)
    monkeypatch.setattr(jobs_module, "delete_job_artifacts", delete_job_artifacts)
    monkeypatch.setattr(jobs_module, "download_job_result", download_job_result)
    monkeypatch.setitem(
        app.dependency_overrides, get_degree_audit_task_enqueuer, lambda: enqueuer
    )
    monkeypatch.setitem(
        app.dependency_overrides,
        verify_degree_audit_worker_token,
        lambda: {"email": "worker@nuspace-test.iam.gserviceaccount.com"},
    )

    create = await member.client.post(
        "/api/degree-audit/jobs/pdf",
        json={
            "year": "2025",
            "majors": ["Computer Science"],
            "pdf_file": base64.b64encode(b"%PDF-1.4 test").decode(),
        },
    )
    assert create.status_code == 202, create.text
    job = create.json()
    job_id = job["id"]
    assert job["status"] == "queued"
    assert enqueuer.enqueued == [job_id]
    assert uploads and uploads[0][0] == job_id

    status = await member.client.get(f"/api/degree-audit/jobs/{job_id}")
    assert status.status_code == 200
    assert status.json()["status"] == "queued"

    other = await owner.client.get(f"/api/degree-audit/jobs/{job_id}")
    assert other.status_code == 404

    audit = AuditResponse(
        year="2025",
        majors=["Computer Science"],
        minors=[],
        audits=[AuditProgramResult(name="Computer Science", type="major", results=[])],
        csv_base64="",
        unmapped_tc_courses=unmapped_tc_courses,
    )
    result_holder[job_id] = {
        "job_id": job_id,
        "status": "succeeded",
        "audit": audit.model_dump(mode="json"),
    }
    complete = await member.client.post(
        f"/api/degree-audit/internal/jobs/{job_id}/complete"
    )
    assert complete.status_code == 200, complete.text
    assert complete.json()["status"] == "succeeded"

    result = await member.client.get(f"/api/degree-audit/jobs/{job_id}/result")
    assert result.status_code == 200, result.text
    assert result.json() == audit.model_dump(mode="json")
    assert deletes == [job_id]

    # The cached-result query is selection-aware and returns the same result.
    cached = await member.client.get(
        "/api/degree-audit/result",
        params={"year": "2025", "majors": "Computer Science"},
    )
    assert cached.status_code == 200
    assert cached.json() == audit.model_dump(mode="json")
