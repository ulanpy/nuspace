import json
from types import SimpleNamespace

import pytest
from backend.modules.courses.degree_audit import jobs as jobs_module
from backend.modules.courses.degree_audit.audit_core import audit_major_key
from backend.modules.courses.degree_audit.jobs import DegreeAuditJobService
from backend.modules.courses.degree_audit.schemas import (
    AuditProgramResult,
    AuditRequestRegistrar,
    AuditResponse,
    TCCourse,
)
from backend.modules.courses.degree_audit.service import DegreeAuditService
from backend.modules.courses.models.degree_audit import DegreeAuditJob
from fastapi import HTTPException


class FakeRepo:
    def __init__(self):
        self.jobs: dict[str, DegreeAuditJob] = {}
        self.results: dict[tuple[str, str, str], dict] = {}

    async def get_active_job(self, *, student_sub: str, request_hash: str):
        for job in self.jobs.values():
            if (
                job.student_sub == student_sub
                and job.request_hash == request_hash
                and job.status in {"queued", "running"}
            ):
                return job
        return None

    async def add_job(self, job: DegreeAuditJob) -> None:
        self.jobs[job.id] = job

    async def flush(self) -> None:
        return None

    async def get_job(
        self, job_id: str, *, student_sub: str | None = None, for_update: bool = False
    ):
        job = self.jobs.get(job_id)
        if job is not None and student_sub is not None and job.student_sub != student_sub:
            return None
        return job

    async def upsert_audit_result(
        self, *, student_sub: str, admission_year: str, major: str, payload: dict
    ) -> None:
        self.results[(student_sub, admission_year, major)] = payload

    async def get_audit_result(self, *, student_sub: str, admission_year: str, major: str):
        payload = self.results.get((student_sub, admission_year, major))
        if payload is None:
            return None
        return SimpleNamespace(
            student_sub=student_sub,
            admission_year=admission_year,
            major=major,
            results=payload["results"],
            summary=payload["summary"],
            warnings=payload["warnings"],
            csv_base64=payload["csv_base64"],
            unmapped_tc_courses=payload["unmapped_tc_courses"],
        )


class FakeUow:
    def __init__(self, repo: FakeRepo):
        self.repo = repo

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    def get_repo(self, cls):
        return self.repo


class FakeDegreeAudit:
    def __init__(self, pdf: bytes = b"%PDF-1.4 test"):
        self.pdf = pdf

    async def fetch_registrar_transcript_pdf(self, username: str, password: str) -> bytes:
        return self.pdf

    async def load_requirement_snapshot(self, repo, *, year, majors, minors):
        return {
            "majors": {major: [] for major in majors},
            "minors": {minor: [] for minor in minors},
        }

    def audit_response_from_row(self, row) -> AuditResponse:
        return DegreeAuditService.audit_response_from_row(row)


class FakeEnqueuer:
    def __init__(self, fail: bool = False):
        self.fail = fail
        self.enqueued: list[str] = []

    async def enqueue(self, job_id: str) -> None:
        if self.fail:
            raise RuntimeError("queue unavailable")
        self.enqueued.append(job_id)


@pytest.fixture
def service_and_fakes(monkeypatch):
    repo = FakeRepo()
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

    service = DegreeAuditJobService(
        degree_audit_service=FakeDegreeAudit(),
        task_enqueuer=enqueuer,
        storage_client=object(),
        bucket_name="degree-audit-tmp",
    )
    return service, repo, enqueuer, uploads, deletes, result_holder


def _registrar_payload() -> AuditRequestRegistrar:
    return AuditRequestRegistrar(
        year="2025",
        majors=["Computer Science"],
        minors=["History"],
        username="",
        password="registrar-secret",
    )


@pytest.mark.asyncio
async def test_registrar_job_uploads_bundle_and_enqueues(service_and_fakes) -> None:
    service, repo, enqueuer, uploads, deletes, _ = service_and_fakes
    uow = FakeUow(repo)

    response = await service.create_registrar_job(
        student_sub="student-1",
        username="student.one",
        payload=_registrar_payload(),
        uow=uow,
    )

    assert response.status == "queued"
    assert response.source == "registrar"
    assert enqueuer.enqueued == [response.id]
    assert deletes == []
    assert len(uploads) == 1
    job_id, input_payload, pdf = uploads[0]
    assert job_id == response.id
    assert input_payload["year"] == "2025"
    assert "password" not in json.dumps(input_payload)
    assert "registrar-secret" not in json.dumps(input_payload)
    assert pdf == b"%PDF-1.4 test"
    assert repo.jobs[response.id].status == "queued"


@pytest.mark.asyncio
async def test_active_job_is_reused_without_second_upload(service_and_fakes) -> None:
    service, repo, enqueuer, uploads, _, _ = service_and_fakes
    uow = FakeUow(repo)
    first = await service.create_registrar_job(
        student_sub="student-1",
        username="student.one",
        payload=_registrar_payload(),
        uow=uow,
    )
    second = await service.create_registrar_job(
        student_sub="student-1",
        username="student.one",
        payload=_registrar_payload(),
        uow=uow,
    )

    assert second.id == first.id
    assert len(uploads) == 1
    assert enqueuer.enqueued == [first.id]


@pytest.mark.asyncio
async def test_enqueue_failure_marks_job_failed(service_and_fakes) -> None:
    service, repo, enqueuer, uploads, deletes, _ = service_and_fakes
    enqueuer.fail = True
    uow = FakeUow(repo)

    with pytest.raises(HTTPException) as exc_info:
        await service.create_registrar_job(
            student_sub="student-1",
            username="student.one",
            payload=_registrar_payload(),
            uow=uow,
        )

    assert exc_info.value.status_code == 503
    assert len(repo.jobs) == 1
    job = next(iter(repo.jobs.values()))
    assert job.status == "failed"
    assert job.error_code == "enqueue_failed"
    assert deletes == [job.id]
    assert uploads


@pytest.mark.asyncio
async def test_started_and_completion_callbacks_persist_result(service_and_fakes) -> None:
    service, repo, enqueuer, _, deletes, result_holder = service_and_fakes
    uow = FakeUow(repo)
    created = await service.create_registrar_job(
        student_sub="student-1",
        username="student.one",
        payload=_registrar_payload(),
        uow=uow,
    )
    await service.mark_started(job_id=created.id, uow=uow)
    assert repo.jobs[created.id].status == "running"
    assert repo.jobs[created.id].started_at is not None

    audit = AuditResponse(
        year="2025",
        majors=["Computer Science"],
        minors=["History"],
        audits=[AuditProgramResult(name="Computer Science", type="major", results=[])],
        csv_base64="",
        unmapped_tc_courses=[TCCourse(code="23125c", title="Directed Study", credits=6.0)],
    )
    result_holder[created.id] = {
        "job_id": created.id,
        "status": "succeeded",
        "audit": audit.model_dump(mode="json"),
    }
    completed = await service.complete_job(job_id=created.id, uow=uow)

    assert completed.status == "succeeded"
    assert repo.jobs[created.id].status == "succeeded"
    key = audit_major_key(["Computer Science"], ["History"])
    assert repo.results[("student-1", "2025", key)]["unmapped_tc_courses"] == [
        course.model_dump(mode="json") for course in audit.unmapped_tc_courses
    ]
    assert deletes == [created.id]

    result = await service.get_job_result(student_sub="student-1", job_id=created.id, uow=uow)
    assert result.model_dump() == audit.model_dump()
    with pytest.raises(HTTPException) as exc_info:
        await service.get_job_result(student_sub="another-student", job_id=created.id, uow=uow)
    assert exc_info.value.status_code == 404
