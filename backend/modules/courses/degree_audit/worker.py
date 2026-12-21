"""Cloud Run worker for asynchronous degree-audit jobs.

Triggered by Cloud Tasks over HTTP with an IAM/OIDC caller. The worker has no
Postgres access: it reads the input bundle from private GCS, computes the audit
with the pure core, writes the result object, and reports completion to the API
through OIDC-authenticated callbacks.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from typing import Any

import httpx
from backend.modules.courses.degree_audit.audit_core import (
    apply_tc_mappings,
    run_audits_from_snapshot,
)
from backend.modules.courses.degree_audit.job_storage import (
    delete_job_artifacts,
    download_job_input,
    upload_job_result,
)
from backend.modules.courses.degree_audit.schemas import TCMapping
from backend.modules.courses.degree_audit.transcript_parser import parse_transcript_bytes
from fastapi import FastAPI, HTTPException
from google.api_core.exceptions import NotFound
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.cloud import storage
from google.oauth2 import id_token
from pydantic import BaseModel, Field

logger = logging.getLogger("degree_audit_worker")

app = FastAPI(title="Nuspace degree-audit worker")


class TaskRequest(BaseModel):
    job_id: str = Field(min_length=1, max_length=64)


class PermanentJobError(Exception):
    """A bad input that retries cannot fix."""


def _bucket_name() -> str:
    bucket = os.environ.get("DEGREE_AUDIT_BUCKET_NAME", "").strip()
    if not bucket:
        project = os.environ.get("GCP_PROJECT_ID", "").strip()
        if project:
            bucket = f"{project}-degree-audit-tmp"
    if not bucket:
        raise RuntimeError("DEGREE_AUDIT_BUCKET_NAME is not configured")
    return bucket


def _api_base_url() -> str:
    base = os.environ.get("DEGREE_AUDIT_API_BASE_URL", "").strip()
    if not base:
        raise RuntimeError("DEGREE_AUDIT_API_BASE_URL is not configured")
    return base.rstrip("/")


def _callback_audience() -> str:
    return os.environ.get("DEGREE_AUDIT_CALLBACK_AUDIENCE", "").strip() or _api_base_url()


def _storage_client() -> storage.Client:
    return storage.Client()


async def _identity_token(audience: str) -> str:
    return await asyncio.to_thread(id_token.fetch_id_token, GoogleAuthRequest(), audience)


async def _post_callback(job_id: str, action: str) -> None:
    audience = _callback_audience()
    url = f"{_api_base_url()}/api/degree-audit/internal/jobs/{job_id}/{action}"
    token = await _identity_token(audience)
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(url, headers={"Authorization": f"Bearer {token}"})
    if response.status_code < 200 or response.status_code >= 300:
        raise RuntimeError(
            f"Degree-audit worker callback {action} failed: "
            f"{response.status_code} {response.text[:200]}"
        )


async def _write_failed_result(
    storage_client: storage.Client, bucket_name: str, job_id: str, detail: str
) -> None:
    await upload_job_result(
        storage_client,
        bucket_name,
        job_id,
        {"job_id": job_id, "status": "failed", "detail": detail},
    )
    await _post_callback(job_id, "complete")
    await delete_job_artifacts(storage_client, bucket_name, job_id)


async def _process_job(storage_client: storage.Client, bucket_name: str, job_id: str) -> str:
    try:
        await _post_callback(job_id, "started")
    except Exception:
        # started_at is useful status detail, but completion carries the result.
        logger.warning("Could not report job start for %s", job_id, exc_info=True)

    try:
        input_payload, pdf_bytes = await download_job_input(storage_client, bucket_name, job_id)
    except NotFound as exc:
        raise PermanentJobError("input_unavailable") from exc

    try:
        year = str(input_payload["year"])
        majors = [str(value) for value in input_payload["majors"]]
        minors = [str(value) for value in input_payload["minors"]]
        requirements = input_payload["requirements"]
        tc_mappings = [
            TCMapping.model_validate(row) for row in input_payload.get("tc_mappings", [])
        ]
    except (KeyError, TypeError, ValueError) as exc:
        raise PermanentJobError("invalid_job_input") from exc

    try:
        transcript = parse_transcript_bytes(pdf_bytes)
    except Exception as exc:
        raise PermanentJobError("invalid_transcript_pdf") from exc

    work, unmapped_tc = apply_tc_mappings(transcript, tc_mappings)
    try:
        response = run_audits_from_snapshot(
            work,
            year=year,
            majors=majors,
            minors=minors,
            snapshot=requirements,
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise PermanentJobError("invalid_job_input") from exc
    response.unmapped_tc_courses = unmapped_tc

    await upload_job_result(
        storage_client,
        bucket_name,
        job_id,
        {
            "job_id": job_id,
            "status": "succeeded",
            "audit": response.model_dump(mode="json"),
        },
    )
    await _post_callback(job_id, "complete")
    await delete_job_artifacts(storage_client, bucket_name, job_id)
    return "succeeded"


async def process_task(job_id: str) -> dict[str, Any]:
    started = time.monotonic()
    storage_client = _storage_client()
    bucket_name = _bucket_name()
    try:
        try:
            status = await _process_job(storage_client, bucket_name, job_id)
        except PermanentJobError as exc:
            logger.warning("Degree-audit job %s failed permanently: %s", job_id, exc)
            await _write_failed_result(storage_client, bucket_name, job_id, str(exc))
            status = "failed"
        return {"job_id": job_id, "status": status}
    finally:
        logger.info(
            "degree_audit_worker job_id=%s duration_ms=%d",
            job_id,
            round((time.monotonic() - started) * 1000),
        )


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/")
async def run_task(payload: TaskRequest) -> dict[str, Any]:
    try:
        return await process_task(payload.job_id)
    except Exception as exc:
        logger.exception("Degree-audit job %s failed transiently", payload.job_id)
        raise HTTPException(status_code=500, detail="degree_audit_worker_failed") from exc
