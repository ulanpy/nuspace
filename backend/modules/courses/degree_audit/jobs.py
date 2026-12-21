"""Orchestration for asynchronous degree-audit jobs.

The API owns the job row and all Postgres access. It fetches registrar
transcripts, snapshots requirements, uploads a private GCS input bundle, and
enqueues a Cloud Task. The Cloud Run worker reports progress/completion back
over OIDC-authenticated callbacks.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Sequence

from backend.common.datetime_utils import utc_now
from backend.core.database.uow import UnitOfWork
from backend.modules.courses.degree_audit.audit_core import (
    audit_major_key,
    audit_result_payload,
)
from backend.modules.courses.degree_audit.job_storage import (
    delete_job_artifacts,
    download_job_result,
    job_prefix,
    upload_job_bundle,
)
from backend.modules.courses.degree_audit.repository import DegreeAuditRepository
from backend.modules.courses.degree_audit.schemas import (
    AuditRequestPDF,
    AuditRequestRegistrar,
    AuditResponse,
    DegreeAuditJobResponse,
    TCMapping,
)
from backend.modules.courses.degree_audit.service import (
    DegreeAuditService,
    normalize_pdf_bytes,
)
from backend.modules.courses.degree_audit.tasks import DegreeAuditTaskEnqueuer
from backend.modules.courses.models.degree_audit import DegreeAuditJob
from fastapi import HTTPException, status
from google.cloud import storage
from sqlalchemy.exc import IntegrityError


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


class DegreeAuditJobService:
    def __init__(
        self,
        *,
        degree_audit_service: DegreeAuditService,
        task_enqueuer: DegreeAuditTaskEnqueuer,
        storage_client: storage.Client,
        bucket_name: str,
        job_stale_seconds: int = 3600,
    ) -> None:
        self.degree_audit = degree_audit_service
        self.task_enqueuer = task_enqueuer
        self.storage_client = storage_client
        self.bucket_name = bucket_name
        self.job_stale_seconds = job_stale_seconds

    async def create_registrar_job(
        self,
        *,
        student_sub: str,
        username: str,
        payload: AuditRequestRegistrar,
        uow: UnitOfWork,
    ) -> DegreeAuditJobResponse:
        pdf_bytes = await self.degree_audit.fetch_registrar_transcript_pdf(
            username, payload.password
        )
        return await self._create_job(
            student_sub=student_sub,
            source="registrar",
            year=payload.year,
            majors=payload.majors,
            minors=payload.minors,
            tc_mappings=payload.tc_mappings,
            pdf_bytes=pdf_bytes,
            uow=uow,
        )

    async def create_pdf_job(
        self,
        *,
        student_sub: str,
        payload: AuditRequestPDF,
        uow: UnitOfWork,
    ) -> DegreeAuditJobResponse:
        return await self._create_job(
            student_sub=student_sub,
            source="pdf",
            year=payload.year,
            majors=payload.majors,
            minors=payload.minors,
            tc_mappings=payload.tc_mappings,
            pdf_bytes=payload.pdf_file,
            uow=uow,
        )

    @staticmethod
    def _normalize_pdf(pdf_bytes: bytes) -> bytes:
        normalized = normalize_pdf_bytes(pdf_bytes)
        if not normalized.lstrip().startswith(b"%PDF"):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="invalid_transcript_pdf",
            )
        return normalized

    @staticmethod
    def _request_hash(
        *,
        source: str,
        year: str,
        majors: Sequence[str],
        minors: Sequence[str],
        tc_mappings: Sequence[TCMapping],
        pdf_bytes: bytes,
    ) -> str:
        payload = {
            "source": source,
            "year": year,
            "majors": list(majors),
            "minors": list(minors),
            "tc_mappings": [mapping.model_dump(mode="json") for mapping in tc_mappings],
            "pdf_sha256": hashlib.sha256(pdf_bytes).hexdigest(),
        }
        return hashlib.sha256(
            json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
                "utf-8"
            )
        ).hexdigest()

    @staticmethod
    def _to_response(job: DegreeAuditJob) -> DegreeAuditJobResponse:
        return DegreeAuditJobResponse(
            id=job.id,
            status=job.status,
            source=job.source,
            created_at=job.created_at,
            started_at=job.started_at,
            finished_at=job.finished_at,
            error=job.error_code,
        )

    async def _create_job(
        self,
        *,
        student_sub: str,
        source: str,
        year: str,
        majors: List[str],
        minors: List[str],
        tc_mappings: List[TCMapping],
        pdf_bytes: bytes,
        uow: UnitOfWork,
    ) -> DegreeAuditJobResponse:
        pdf_bytes = self._normalize_pdf(pdf_bytes)
        request_hash = self._request_hash(
            source=source,
            year=year,
            majors=majors,
            minors=minors,
            tc_mappings=tc_mappings,
            pdf_bytes=pdf_bytes,
        )

        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            existing = await repo.get_active_job(student_sub=student_sub, request_hash=request_hash)
            if existing is not None:
                return self._to_response(existing)
            requirements = await self.degree_audit.load_requirement_snapshot(
                repo, year=year, majors=majors, minors=minors
            )

        job_id = str(uuid.uuid4())
        input_payload = {
            "version": 1,
            "year": year,
            "majors": list(majors),
            "minors": list(minors),
            "tc_mappings": [mapping.model_dump(mode="json") for mapping in tc_mappings],
            "requirements": requirements,
        }
        try:
            await upload_job_bundle(
                self.storage_client,
                self.bucket_name,
                job_id,
                input_payload,
                pdf_bytes,
            )
            response: DegreeAuditJobResponse
            try:
                async with uow:
                    repo = uow.get_repo(DegreeAuditRepository)
                    existing = await repo.get_active_job(
                        student_sub=student_sub, request_hash=request_hash
                    )
                    if existing is not None:
                        response = self._to_response(existing)
                    else:
                        now = utc_now()
                        job = DegreeAuditJob(
                            id=job_id,
                            student_sub=student_sub,
                            source=source,
                            status="queued",
                            admission_year=year,
                            majors=list(majors),
                            minors=list(minors),
                            request_hash=request_hash,
                            input_prefix=job_prefix(job_id),
                            created_at=now,
                            updated_at=now,
                        )
                        await repo.add_job(job)
                        await repo.flush()
                        response = self._to_response(job)
            except IntegrityError:
                # Another concurrent request won the active-job unique index.
                async with uow:
                    repo = uow.get_repo(DegreeAuditRepository)
                    existing = await repo.get_active_job(
                        student_sub=student_sub, request_hash=request_hash
                    )
                await delete_job_artifacts(self.storage_client, self.bucket_name, job_id)
                if existing is not None:
                    return self._to_response(existing)
                raise

            if response.id != job_id:
                # Another request created the active job while we uploaded.
                await delete_job_artifacts(self.storage_client, self.bucket_name, job_id)
                return response
        except HTTPException:
            raise
        except Exception:
            await delete_job_artifacts(self.storage_client, self.bucket_name, job_id)
            raise

        try:
            await self.task_enqueuer.enqueue(job_id)
        except Exception as exc:
            await self._mark_enqueue_failed(job_id, uow)
            await delete_job_artifacts(self.storage_client, self.bucket_name, job_id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="degree_audit_enqueue_failed",
            ) from exc
        return response

    async def _mark_enqueue_failed(self, job_id: str, uow: UnitOfWork) -> None:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            job = await repo.get_job(job_id, for_update=True)
            if job is not None and job.status == "queued":
                job.status = "failed"
                job.error_code = "enqueue_failed"
                job.finished_at = utc_now()

    async def get_job(
        self, *, student_sub: str, job_id: str, uow: UnitOfWork
    ) -> DegreeAuditJobResponse:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            job = await repo.get_job(job_id, student_sub=student_sub)
            if job is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="degree_audit_job_not_found",
                )
            created_at = _aware(job.created_at)
            if (
                job.status in {"queued", "running"}
                and created_at is not None
                and utc_now() - created_at >= timedelta(seconds=self.job_stale_seconds)
            ):
                job.status = "failed"
                job.error_code = "job_timeout"
                job.finished_at = utc_now()
            return self._to_response(job)

    async def get_job_result(
        self, *, student_sub: str, job_id: str, uow: UnitOfWork
    ) -> AuditResponse:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            job = await repo.get_job(job_id, student_sub=student_sub)
            if job is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="degree_audit_job_not_found",
                )
            if job.status != "succeeded":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="degree_audit_job_not_ready",
                )
            row = await repo.get_audit_result(
                student_sub=job.student_sub,
                admission_year=job.admission_year,
                major=audit_major_key(job.majors or [], job.minors or []),
            )
            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="degree_audit_result_not_found",
                )
            return self.degree_audit.audit_response_from_row(row)

    async def mark_started(self, *, job_id: str, uow: UnitOfWork) -> DegreeAuditJobResponse:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            job = await repo.get_job(job_id, for_update=True)
            if job is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="degree_audit_job_not_found",
                )
            if job.status == "queued":
                job.status = "running"
                job.started_at = job.started_at or utc_now()
            return self._to_response(job)

    async def complete_job(self, *, job_id: str, uow: UnitOfWork) -> DegreeAuditJobResponse:
        try:
            result = await download_job_result(self.storage_client, self.bucket_name, job_id)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="degree_audit_result_unavailable",
            ) from exc
        if result.get("job_id") != job_id:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="degree_audit_result_mismatch",
            )
        result_status = result.get("status")
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            job = await repo.get_job(job_id, for_update=True)
            if job is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="degree_audit_job_not_found",
                )
            if job.status != "succeeded":
                if result_status == "failed":
                    job.status = "failed"
                    job.error_code = str(result.get("detail") or "worker_failed")[:64]
                elif result_status == "succeeded":
                    try:
                        audit = AuditResponse.model_validate(result.get("audit"))
                    except Exception as exc:
                        raise HTTPException(
                            status_code=status.HTTP_502_BAD_GATEWAY,
                            detail="degree_audit_invalid_result",
                        ) from exc
                    await repo.upsert_audit_result(
                        student_sub=job.student_sub,
                        admission_year=job.admission_year,
                        major=audit_major_key(job.majors or [], job.minors or []),
                        payload=audit_result_payload(audit),
                    )
                    job.status = "succeeded"
                    job.error_code = None
                else:
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail="degree_audit_invalid_result",
                    )
                job.finished_at = job.finished_at or utc_now()
            response = self._to_response(job)

        await delete_job_artifacts(self.storage_client, self.bucket_name, job_id)
        return response
