"""GCS handoff for asynchronous degree-audit jobs.

The API writes a job input bundle (request + requirement snapshot + transcript
PDF) under a private prefix. The worker reads that prefix and writes one result
object. Deletion is best-effort; the bucket lifecycle removes abandoned objects.
"""

from __future__ import annotations

import asyncio
import json
from typing import Any

from google.api_core.exceptions import NotFound
from google.cloud import storage

DEGREE_AUDIT_JOBS_PREFIX = "degree-audit/jobs"
INPUT_JSON_NAME = "input.json"
TRANSCRIPT_PDF_NAME = "transcript.pdf"
RESULT_JSON_NAME = "result.json"


def job_prefix(job_id: str) -> str:
    return f"{DEGREE_AUDIT_JOBS_PREFIX}/{job_id}"


def job_object(job_id: str, name: str) -> str:
    return f"{job_prefix(job_id)}/{name}"


def input_json_object(job_id: str) -> str:
    return job_object(job_id, INPUT_JSON_NAME)


def transcript_pdf_object(job_id: str) -> str:
    return job_object(job_id, TRANSCRIPT_PDF_NAME)


def result_json_object(job_id: str) -> str:
    return job_object(job_id, RESULT_JSON_NAME)


def _upload_bytes(
    storage_client: storage.Client,
    bucket_name: str,
    object_name: str,
    data: bytes,
    content_type: str,
) -> None:
    storage_client.bucket(bucket_name).blob(object_name).upload_from_string(
        data, content_type=content_type
    )


def _download_bytes(storage_client: storage.Client, bucket_name: str, object_name: str) -> bytes:
    return storage_client.bucket(bucket_name).blob(object_name).download_as_bytes()


def _download_json(
    storage_client: storage.Client, bucket_name: str, object_name: str
) -> dict[str, Any]:
    raw = json.loads(_download_bytes(storage_client, bucket_name, object_name).decode("utf-8"))
    if not isinstance(raw, dict):
        raise ValueError("Expected a JSON object")
    return raw


def _delete_object(storage_client: storage.Client, bucket_name: str, object_name: str) -> None:
    try:
        storage_client.bucket(bucket_name).blob(object_name).delete()
    except NotFound:
        pass


def _delete_prefix(storage_client: storage.Client, bucket_name: str, prefix: str) -> None:
    bucket = storage_client.bucket(bucket_name)
    for blob in bucket.list_blobs(prefix=prefix):
        try:
            blob.delete()
        except NotFound:
            pass


async def upload_job_bundle(
    storage_client: storage.Client,
    bucket_name: str,
    job_id: str,
    input_payload: dict[str, Any],
    transcript_pdf: bytes,
) -> None:
    await asyncio.to_thread(
        _upload_bytes,
        storage_client,
        bucket_name,
        input_json_object(job_id),
        json.dumps(input_payload, ensure_ascii=False).encode("utf-8"),
        "application/json",
    )
    await asyncio.to_thread(
        _upload_bytes,
        storage_client,
        bucket_name,
        transcript_pdf_object(job_id),
        transcript_pdf,
        "application/pdf",
    )


async def download_job_input(
    storage_client: storage.Client, bucket_name: str, job_id: str
) -> tuple[dict[str, Any], bytes]:
    input_payload, transcript_pdf = await asyncio.gather(
        asyncio.to_thread(_download_json, storage_client, bucket_name, input_json_object(job_id)),
        asyncio.to_thread(
            _download_bytes, storage_client, bucket_name, transcript_pdf_object(job_id)
        ),
    )
    return input_payload, transcript_pdf


async def upload_job_result(
    storage_client: storage.Client,
    bucket_name: str,
    job_id: str,
    payload: dict[str, Any],
) -> None:
    await asyncio.to_thread(
        _upload_bytes,
        storage_client,
        bucket_name,
        result_json_object(job_id),
        json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        "application/json",
    )


async def download_job_result(
    storage_client: storage.Client, bucket_name: str, job_id: str
) -> dict[str, Any]:
    return await asyncio.to_thread(
        _download_json, storage_client, bucket_name, result_json_object(job_id)
    )


async def delete_job_artifacts(
    storage_client: storage.Client, bucket_name: str, job_id: str
) -> None:
    await asyncio.to_thread(_delete_prefix, storage_client, bucket_name, job_prefix(job_id))
