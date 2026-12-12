"""GCS artifact paths and helpers for the registrar schedule catalog."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Sequence

from google.api_core.exceptions import GoogleAPIError, NotFound, PreconditionFailed
from google.cloud import storage

logger = logging.getLogger(__name__)

SCHEDULE_GCS_OBJECT = "registrar/course_schedule_catalog.json"
SCHEDULE_GCS_META_OBJECT = "registrar/meta.json"
SCHEDULE_GCS_ACTIVITY_OBJECT = "registrar/sync-activity.json"

FIXTURES_DIR = Path(__file__).resolve().parents[3] / "fixtures" / "registrar"
SCHEDULE_FIXTURE_CATALOG = FIXTURES_DIR / "course_schedule_catalog.json"
SCHEDULE_FIXTURE_META = FIXTURES_DIR / "meta.json"


def load_local_schedule_catalog_fixture() -> list[dict] | None:
    """
    Load committed registrar schedule JSON for local debug (IS_DEBUG=true).

    Returns None if the fixture file is missing or invalid.
    """
    if not SCHEDULE_FIXTURE_CATALOG.is_file():
        logger.info("Local schedule fixture not found at %s", SCHEDULE_FIXTURE_CATALOG)
        return None

    try:
        raw = SCHEDULE_FIXTURE_CATALOG.read_text(encoding="utf-8")
        data = json.loads(raw)
    except Exception:
        logger.exception("Failed to read local schedule fixture at %s", SCHEDULE_FIXTURE_CATALOG)
        return None

    if not isinstance(data, list):
        logger.error("Local schedule fixture at %s is not a JSON list", SCHEDULE_FIXTURE_CATALOG)
        return None

    if SCHEDULE_FIXTURE_META.is_file():
        logger.info("Using local schedule fixture meta from %s", SCHEDULE_FIXTURE_META)
    else:
        logger.info("Local schedule fixture meta missing at %s", SCHEDULE_FIXTURE_META)

    return data


def load_local_schedule_meta_fixture() -> dict | None:
    """Load the committed schedule metadata for local debug."""
    if not SCHEDULE_FIXTURE_META.is_file():
        logger.info("Local schedule fixture meta missing at %s", SCHEDULE_FIXTURE_META)
        return None
    try:
        data = json.loads(SCHEDULE_FIXTURE_META.read_text(encoding="utf-8"))
    except Exception:
        logger.exception("Failed to read local schedule fixture meta at %s", SCHEDULE_FIXTURE_META)
        return None
    return data if isinstance(data, dict) else None


def download_schedule_meta(
    storage_client: storage.Client,
    bucket_name: str,
    *,
    object_name: str = SCHEDULE_GCS_META_OBJECT,
) -> dict | None:
    """Return existing meta.json dict, or None if missing/unreadable."""
    try:
        blob = storage_client.bucket(bucket_name).blob(object_name)
        if not blob.exists():
            return None
        data = json.loads(blob.download_as_bytes().decode("utf-8"))
    except Exception:
        logger.exception(
            "Failed to download schedule meta from gs://%s/%s", bucket_name, object_name
        )
        return None
    return data if isinstance(data, dict) else None


def upload_schedule_meta(
    storage_client: storage.Client,
    bucket_name: str,
    meta: dict,
    *,
    object_name: str = SCHEDULE_GCS_META_OBJECT,
) -> None:
    """Write meta.json only (does not touch the catalog artifact)."""
    blob = storage_client.bucket(bucket_name).blob(object_name)
    blob.upload_from_string(json.dumps(meta, ensure_ascii=False), content_type="application/json")


@contextmanager
def track_schedule_sync(storage_client: storage.Client, bucket_name: str) -> Iterator[None]:
    """Track the active Registrar job without changing the catalog or its metadata."""
    blob = storage_client.bucket(bucket_name).blob(SCHEDULE_GCS_ACTIVITY_OBJECT)
    generation = None
    try:
        blob.upload_from_string(
            json.dumps({"started_at": datetime.now(timezone.utc).isoformat()}),
            content_type="application/json",
        )
        generation = blob.generation
    except GoogleAPIError:
        logger.warning("Could not publish schedule sync activity", exc_info=True)
    try:
        yield
    finally:
        if generation is not None:
            try:
                # Another run may have replaced this marker.
                blob.delete(if_generation_match=int(generation))
            except (NotFound, PreconditionFailed):
                pass
            except GoogleAPIError:
                logger.warning("Could not clear schedule sync activity", exc_info=True)


def download_schedule_catalog(
    storage_client: storage.Client,
    bucket_name: str,
    *,
    object_name: str = SCHEDULE_GCS_OBJECT,
) -> list[dict] | None:
    """
    Download parsed schedule documents from GCS.

    Returns None if the object is missing or unreadable (caller should abort).
    Returns [] if the object exists but contains an empty list.
    """
    try:
        blob = storage_client.bucket(bucket_name).blob(object_name)
        if not blob.exists():
            logger.warning("GCS object gs://%s/%s does not exist", bucket_name, object_name)
            return None
        raw = blob.download_as_bytes()
        data = json.loads(raw.decode("utf-8"))
    except Exception:
        logger.exception(
            "Failed to download schedule catalog from gs://%s/%s", bucket_name, object_name
        )
        return None

    if not isinstance(data, list):
        logger.error(
            "Schedule catalog GCS object gs://%s/%s is not a JSON list",
            bucket_name,
            object_name,
        )
        return None

    return data


def upload_schedule_catalog(
    storage_client: storage.Client,
    bucket_name: str,
    documents: Sequence[dict],
    *,
    catalog_object: str = SCHEDULE_GCS_OBJECT,
    meta_object: str = SCHEDULE_GCS_META_OBJECT,
    meta: dict | None = None,
    if_generation_match: int | None = None,
) -> None:
    """Upload catalog JSON and optional meta sidecar. Caller must ensure documents non-empty."""
    bucket = storage_client.bucket(bucket_name)
    catalog_blob = bucket.blob(catalog_object)
    catalog_blob.upload_from_string(
        json.dumps(list(documents), ensure_ascii=False),
        content_type="application/json",
        if_generation_match=if_generation_match,
    )
    if meta is not None:
        meta_blob = bucket.blob(meta_object)
        meta_blob.upload_from_string(
            json.dumps(meta, ensure_ascii=False),
            content_type="application/json",
        )


def read_schedule_catalog(
    storage_client: storage.Client, bucket_name: str, *, object_name: str
) -> tuple[list[dict], int]:
    """Read a specific live generation for a conditional read-modify-write."""
    blob = storage_client.bucket(bucket_name).blob(object_name)
    try:
        blob.reload()
    except NotFound:
        return [], 0
    generation = int(blob.generation)
    documents = json.loads(blob.download_as_bytes(if_generation_match=generation))
    if not isinstance(documents, list):
        raise ValueError("Existing schedule catalog must be a JSON list")
    return documents, generation


def merge_schedule_term(existing: list[dict], documents: list[dict], term_id: str) -> list[dict]:
    """Replace one term while retaining the document IDs of all other terms."""
    if not documents:
        raise ValueError("Cannot replace a semester with an empty catalog")

    def validate(rows: list[dict]) -> None:
        ids = set()
        for row in rows:
            if not isinstance(row, dict) or not row.get("id") or not row.get("term_id"):
                raise ValueError("Schedule catalog rows require an id and term_id")
            key = str(row["id"])
            if key in ids:
                raise ValueError(f"Duplicate schedule catalog ID: {key}")
            ids.add(key)

    validate(existing)
    validate(documents)
    if any(str(row["term_id"]) != term_id for row in documents):
        raise ValueError(f"New schedule catalog contains records outside term {term_id}")
    merged = [row for row in existing if str(row["term_id"]) != term_id] + documents
    validate(merged)
    return merged
