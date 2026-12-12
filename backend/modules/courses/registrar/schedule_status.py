import asyncio
import json
from datetime import datetime, timedelta, timezone

from backend.common.utils.meilisearch import get
from backend.modules.courses.registrar.schedule_gcs import (
    SCHEDULE_GCS_ACTIVITY_OBJECT,
    download_schedule_meta,
    load_local_schedule_meta_fixture,
)
from backend.modules.courses.registrar.schedule_sync import SCHEDULE_INDEX_UID
from backend.modules.courses.registrar.schemas import ScheduleSyncStatus
from google.cloud import storage
from httpx import AsyncClient, HTTPError
from pydantic import AwareDatetime, TypeAdapter, ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError

_timestamp = TypeAdapter(AwareDatetime)
_JOB_TIMEOUT = timedelta(hours=1)


def _read_timestamp(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        return _timestamp.validate_python(value)
    except ValidationError:
        return None


async def read_schedule_sync_status(
    *,
    term: str | None,
    active_term: str | None,
    local_snapshot: bool,
    meilisearch: AsyncClient,
    storage_client: storage.Client,
    bucket_name: str,
    redis: Redis,
) -> ScheduleSyncStatus:
    automatic = not local_snapshot and term is not None and term == active_term
    if local_snapshot:
        meta = load_local_schedule_meta_fixture() or {}
        synced_at = meta.get("synced_at") if term == meta.get("term_id") else None
        return ScheduleSyncStatus(
            last_synced_at=_read_timestamp(synced_at),
            syncing=False,
            automatic=False,
            local_snapshot=True,
        )

    cache_key = f"schedule_catalog:ui_status:{active_term}:{term}"
    try:
        if cached := await redis.get(cache_key):
            return ScheduleSyncStatus.model_validate_json(cached)
    except (RedisError, ValidationError):
        pass

    last_synced_at = None
    if term is not None:
        try:
            result = await get(
                client=meilisearch,
                storage_name=SCHEDULE_INDEX_UID,
                keyword="",
                filters=[f"term_id = {json.dumps(term)}"],
                page=1,
                size=1,
                attributes_to_retrieve=["registrar_synced_at"],
            )
        except HTTPError:
            result = {}
        if hits := result.get("hits"):
            last_synced_at = _read_timestamp(hits[0].get("registrar_synced_at"))

    syncing = False
    if automatic:
        activity = await asyncio.to_thread(
            download_schedule_meta,
            storage_client,
            bucket_name,
            object_name=SCHEDULE_GCS_ACTIVITY_OBJECT,
        )
        if started_at := _read_timestamp((activity or {}).get("started_at")):
            age = datetime.now(timezone.utc) - started_at
            syncing = timedelta(0) <= age < _JOB_TIMEOUT

    status = ScheduleSyncStatus(
        last_synced_at=last_synced_at,
        syncing=syncing,
        automatic=automatic,
        local_snapshot=False,
    )
    try:
        await redis.set(cache_key, status.model_dump_json(), ex=20)
    except RedisError:
        pass
    return status
