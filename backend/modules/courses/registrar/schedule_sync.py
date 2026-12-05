import logging
from typing import Sequence
from uuid import uuid4

from backend.common.utils.meilisearch import wait_for_task
from backend.modules.courses.registrar.schedule_gcs import (
    SCHEDULE_GCS_OBJECT,
    download_schedule_catalog,
    load_local_schedule_catalog_fixture,
)
from backend.modules.courses.registrar.schedule_sync_worker import (
    merge_priorities_into_schedule,
)
from backend.modules.search import embeddings
from google.cloud import storage
from httpx import AsyncClient

logger = logging.getLogger(__name__)

SCHEDULE_PDF_URL = None  # legacy; PDF parsing lives in Cloud Run Job
SCHEDULE_INDEX_UID = "course_schedule_catalog"
SCHEDULE_PRIMARY_KEY = "id"

# Re-export for tests / callers that imported merge from this module
_merge_priorities_into_schedule = merge_priorities_into_schedule

SCHEDULE_SEARCHABLE_ATTRIBUTES: Sequence[str] = (
    "course_code",
    "title",
    "school",
    "level",
    "sections.section_code",
    "sections.faculty",
)
SCHEDULE_FILTERABLE_ATTRIBUTES: Sequence[str] = ("term", "term_id", "school", "level")


async def _recreate_schedule_index(
    meilisearch_client: AsyncClient, documents: Sequence[dict]
) -> None:
    build_uid = f"{SCHEDULE_INDEX_UID}_{uuid4().hex}"
    create = await meilisearch_client.post(
        "/indexes", json={"uid": build_uid, "primaryKey": SCHEDULE_PRIMARY_KEY}
    )
    await wait_for_task(meilisearch_client, create)
    try:
        settings = await meilisearch_client.patch(
            f"/indexes/{build_uid}/settings",
            json={
                "searchableAttributes": list(SCHEDULE_SEARCHABLE_ATTRIBUTES),
                "filterableAttributes": list(SCHEDULE_FILTERABLE_ATTRIBUTES),
            },
        )
        await wait_for_task(meilisearch_client, settings)
        upload = await meilisearch_client.post(f"/indexes/{build_uid}/documents", json=documents)
        await wait_for_task(meilisearch_client, upload)

        live = await meilisearch_client.get(f"/indexes/{SCHEDULE_INDEX_UID}")
        if live.status_code == 404:
            create_live = await meilisearch_client.post(
                "/indexes", json={"uid": SCHEDULE_INDEX_UID, "primaryKey": SCHEDULE_PRIMARY_KEY}
            )
            await wait_for_task(meilisearch_client, create_live)
        else:
            live.raise_for_status()
        swap = await meilisearch_client.post(
            "/swap-indexes", json=[{"indexes": [SCHEDULE_INDEX_UID, build_uid]}]
        )
        await wait_for_task(meilisearch_client, swap)
    finally:
        delete = await meilisearch_client.delete(f"/indexes/{build_uid}")
        if delete.status_code != 404:
            await wait_for_task(meilisearch_client, delete)


async def sync_schedule_catalog(
    meilisearch_client: AsyncClient,
    *,
    storage_client: storage.Client,
    bucket_name: str,
    gcs_object: str = SCHEDULE_GCS_OBJECT,
    prefer_local_fixture: bool = False,
) -> int:
    """
    Load pre-parsed registrar schedule JSON from GCS and upload into Meilisearch.

    PDF discovery/parsing runs in Cloud Run Job (schedule_sync_job); this path is
    lightweight I/O only so API restarts do not spike CPU.

    When prefer_local_fixture is True (local IS_DEBUG), load committed fixture first.
    """
    documents: list[dict] | None = None
    if prefer_local_fixture:
        documents = load_local_schedule_catalog_fixture()
        if documents is not None:
            logger.info("Loaded %s schedule entries from local debug fixture", len(documents))

    if documents is None:
        documents = download_schedule_catalog(storage_client, bucket_name, object_name=gcs_object)

    if documents is None:
        logger.warning(
            "Schedule catalog GCS object gs://%s/%s missing or unreadable; "
            "aborting sync to preserve existing Meilisearch data.",
            bucket_name,
            gcs_object,
        )
        return 0

    if not documents:
        logger.warning(
            "Schedule catalog GCS object gs://%s/%s is empty; "
            "aborting sync to preserve existing Meilisearch data.",
            bucket_name,
            gcs_object,
        )
        return 0

    await _recreate_schedule_index(meilisearch_client, documents)
    await embeddings.embed_documents(
        SCHEDULE_INDEX_UID,
        documents,
        ("course_code", "title", "school", "level"),
        primary_key=SCHEDULE_PRIMARY_KEY,
        prune=True,
    )
    logger.info("Synced %s registrar schedule entries from GCS", len(documents))
    return len(documents)
