"""The search indexes outlive a restart and stay current without a rebuild (#438).

Writes go over HTTP and are read back over HTTP. Meilisearch is read directly
only where the index itself is the thing under test: that boot leaves it alone,
and that the rebuild and the write-time upsert produce the same documents.
"""

import asyncio
import csv
import sys
from collections.abc import Awaitable, Callable
from datetime import datetime, timezone
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from backend.bootstrap import meilisearch as bootstrap
from backend.bootstrap.backfill_search_embeddings import backfill
from backend.bootstrap.search_indexes import ALL_MEILISEARCH_INDEXES
from backend.common.utils import meilisearch
from backend.modules.courses.course_info.chunks import refresh_course_chunks
from backend.modules.courses.csv_parsers.grade_reports import dump_csv_to_database
from backend.modules.courses.models import Course, CourseInfo, GradeReport
from backend.modules.courses.registrar.schedule_sync import _recreate_schedule_index
from backend.modules.courses.registrar.schemas import (
    SchedulePreferences,
    ScheduleResponse,
)
from backend.modules.courses.registrar.service import RegistrarService
from backend.modules.events.models import (
    Event,
    EventStatus,
    EventTag,
    EventType,
    RegistrationPolicy,
)
from backend.modules.pages.models import Page, PageVisibility
from backend.modules.search.embeddings import DIMENSIONS, EmbeddingIndex
from backend.tests.harness import BACKEND_DIR, Viewer

Settled = Callable[[], Awaitable[None]]


async def _documents(app: FastAPI, uid: str) -> dict[int | str, dict]:
    response = await app.state.meilisearch_client.get(
        f"/indexes/{uid}/documents", params={"limit": 1000}
    )
    response.raise_for_status()
    return {doc["id"]: doc for doc in response.json()["results"]}


# --- Write-time maintenance, over HTTP ---------------------------------------


@pytest.mark.asyncio
async def test_a_page_is_searchable_from_create_to_delete(
    guest: Viewer, member: Viewer, search_settled: Settled
) -> None:
    created = await member.client.post(
        "/api/pages",
        json={"name": "Quantum Chess Club", "slug": "quantum-chess"},
    )
    assert created.status_code == 200

    async def search(keyword: str) -> list[str]:
        await search_settled()
        response = await guest.client.get("/api/pages", params={"keyword": keyword})
        assert response.status_code == 200
        return [item["slug"] for item in response.json()["items"]]

    assert await search("Quantum") == ["quantum-chess"]

    edited = await member.client.patch(
        "/api/pages/quantum-chess", json={"name": "Zebra Chess Club"}
    )
    assert edited.status_code == 200
    assert await search("Quantum") == []
    assert await search("Zebra") == ["quantum-chess"]

    assert (await member.client.delete("/api/pages/quantum-chess")).status_code == 204
    assert await search("Zebra") == []


@pytest.mark.asyncio
async def test_a_course_created_by_a_schedule_sync_is_searchable(
    app: FastAPI,
    guest: Viewer,
    member: Viewer,
    search_settled: Settled,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Use the imported schedule's semester and a catalog with production settings.
    term_id = "825"
    monkeypatch.setattr(
        RegistrarService,
        "parse_schedule_pdf",
        lambda self, pdf, *, expected_term: ScheduleResponse(
            data=[[] for _ in range(7)],
            preferences=SchedulePreferences(classes=["PHYS 161"], colors={}),
        ),
    )
    await _recreate_schedule_index(
        app.state.meilisearch_client,
        [
            {
                "id": "cat-phys-161",
                "course_code": "PHYS 161",
                "term": "Fall 2026",
                "term_id": term_id,
                "title": "Physics I",
                "school": "SSH",
                "level": "UG",
            }
        ],
    )
    await search_settled()

    synced = await member.client.post(
        "/api/registered_courses/sync/pdf",
        json={"pdf_file": "not-a-real-pdf", "term_id": term_id},
    )
    assert synced.status_code == 200, synced.text
    await search_settled()

    found = await guest.client.get("/api/courses", params={"keyword": "PHYS"})
    assert found.status_code == 200
    assert [course["course_code"] for course in found.json()["courses"]] == ["PHYS 161"]


@pytest.mark.asyncio
async def test_grade_reports_loaded_from_a_csv_are_searchable(
    app: FastAPI, guest: Viewer, search_settled: Settled, tmp_path: Path
) -> None:
    csv_path = tmp_path / "grades.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=["course_code", "course_title", "term"])
        writer.writeheader()
        for number in range(1, 4):
            writer.writerow(
                {"course_code": f"ZOOL {number}", "course_title": "Zoology", "term": "FA2025"}
            )

    stats = await dump_csv_to_database(
        str(csv_path),
        app.state.db_manager,
        app.state.meilisearch_client,
        batch_size=2,
    )
    assert stats == {"inserted": 3, "reused": 0, "unlinked": 0, "errors": 0}
    await search_settled()

    found = await guest.client.get("/api/grades", params={"keyword": "Zoology"})
    assert found.status_code == 200
    assert len(found.json()["items"]) == 3


# --- Startup leaves the indexes alone ----------------------------------------


@pytest.mark.asyncio
async def test_startup_keeps_what_the_indexes_hold(app: FastAPI, db) -> None:
    client = app.state.meilisearch_client
    response = await client.post("/indexes/pages/documents", json=[{"id": 1, "name": "Survivor"}])
    await meilisearch.wait_for_task(client, response)

    # What the lifespan runs for Meilisearch, against a fresh app object.
    restarted = FastAPI()
    await bootstrap.setup_meilisearch(restarted, index_configs=ALL_MEILISEARCH_INDEXES)
    await restarted.state.meili_ensure_task
    try:
        survivors = await _documents(app, "pages")
    finally:
        await bootstrap.cleanup_meilisearch(restarted)

    assert survivors[1]["name"] == "Survivor"


@pytest.mark.asyncio
async def test_startup_creates_missing_indexes_with_their_facets(app: FastAPI, db) -> None:
    client = app.state.meilisearch_client
    response = await client.delete("/indexes/pages")
    await meilisearch.wait_for_task(client, response)

    restarted = FastAPI()
    await bootstrap.setup_meilisearch(restarted, index_configs=ALL_MEILISEARCH_INDEXES)
    await restarted.state.meili_ensure_task
    await bootstrap.cleanup_meilisearch(restarted)

    settings = (await client.get("/indexes/pages/settings")).json()
    assert settings["searchableAttributes"] == ["name", "content_text"]
    assert settings["filterableAttributes"] == ["visibility", "id"]
    assert (await _documents(app, "pages")) == {}


# --- The explicit rebuild ----------------------------------------------------


class _CountingClient:
    """The app's Meilisearch client, counting the document batches sent to each index."""

    def __init__(self, inner: httpx.AsyncClient) -> None:
        self._inner = inner
        self.batches: list[tuple[str, int]] = []

    async def post(self, url, **kwargs):
        if url.endswith("/documents"):
            self.batches.append((url.split("/")[2], len(kwargs["json"])))
        return await self._inner.post(url, **kwargs)

    def __getattr__(self, name):
        return getattr(self._inner, name)


@pytest.mark.asyncio
async def test_the_rebuild_repopulates_from_postgres_in_batches(
    app: FastAPI,
    guest: Viewer,
    member: Viewer,
    db: async_sessionmaker[AsyncSession],
    search_settled: Settled,
) -> None:
    async with db.begin() as session:
        session.add_all(
            GradeReport(
                course_code=f"REBU {n}", course_title=f"Rebuilt Fellowship {n}", term="FA2025"
            )
            for n in range(5)
        )
    # A document whose row is gone: the rebuild must not keep it.
    await meilisearch.upsert(
        app.state.meilisearch_client, "grade_reports", {"id": 999, "course_title": "Rebuilt Ghost"}
    )
    await search_settled()

    client = _CountingClient(app.state.meilisearch_client)
    counts = await bootstrap.rebuild_indexes(
        client, app.state.db_manager, ALL_MEILISEARCH_INDEXES, batch_size=2
    )

    assert counts["grade_reports"] == 5
    assert [n for uid, n in client.batches if uid.startswith("grade_reports")] == [2, 2, 1]
    response = await guest.client.get("/api/grades", params={"keyword": "Rebuilt", "size": 20})
    names = sorted(item["course_title"] for item in response.json()["items"])
    assert names == [f"Rebuilt Fellowship {n}" for n in range(5)]
    # No staging index is left behind.
    uids = {
        index["uid"]
        for index in (await app.state.meilisearch_client.get("/indexes")).json()["results"]
    }
    assert not any(uid.endswith("__rebuild") for uid in uids)


@pytest.mark.asyncio
async def test_the_rebuild_command_fills_the_indexes(
    guest: Viewer, db: async_sessionmaker[AsyncSession], search_settled: Settled
) -> None:
    async with db.begin() as session:
        session.add(
            GradeReport(course_code="COMM 1", course_title="Commanded Fellowship", term="FA2025")
        )

    process = await asyncio.create_subprocess_exec(
        sys.executable,
        "-m",
        "backend.bootstrap.rebuild_search",
        "--skip-catalog",
        cwd=BACKEND_DIR.parent,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    output, _ = await process.communicate()

    assert process.returncode == 0, output.decode()
    assert "grade_reports: 1 documents" in output.decode()
    response = await guest.client.get("/api/grades", params={"keyword": "Commanded"})
    assert [item["course_title"] for item in response.json()["items"]] == ["Commanded Fellowship"]


@pytest.mark.asyncio
async def test_backfill_embeds_existing_pages_and_events_without_rebuilding_meilisearch(
    app: FastAPI, member: Viewer, db: async_sessionmaker[AsyncSession]
) -> None:
    async with db.begin() as session:
        session.add_all(
            [
                Page(name="Old Page", slug="old-page", content_text="A saved page"),
                Event(
                    creator_sub=member.sub,
                    policy=RegistrationPolicy.open,
                    name="Old Event",
                    place="Hall",
                    start_datetime=datetime(2020, 1, 1, tzinfo=timezone.utc),
                    end_datetime=datetime(2020, 1, 2, tzinfo=timezone.utc),
                    description="A past event",
                    type=EventType.social,
                    status=EventStatus.approved,
                    tag=EventTag.regular,
                ),
                GradeReport(course_code="MATH 161", course_title="Calculus I", term="FA2025"),
            ]
        )

    embedded = []

    class RecordingEmbedder:
        async def embed(self, texts, *, task):
            assert task == "RETRIEVAL_DOCUMENT"
            embedded.extend(texts)
            return [[1.0] * DIMENSIONS for _ in texts]

    vectors = EmbeddingIndex(RecordingEmbedder(), db)
    assert await backfill(app.state.db_manager, vectors, batch_size=1) == {
        "page": 1,
        "event": 1,
        "course_info": 0,
        "course_info_chunk": 0,
    }
    assert not any((await backfill(app.state.db_manager, vectors, batch_size=1)).values())
    assert embedded == ["Old Page\nA saved page", "Old Event\nA past event"]
    assert await _documents(app, "pages") == {}
    assert await _documents(app, "events") == {}


@pytest.mark.asyncio
async def test_the_rebuild_and_the_write_time_upsert_write_the_same_documents(
    app: FastAPI,
    member: Viewer,
    site_admin: Viewer,
    db: async_sessionmaker[AsyncSession],
    search_settled: Settled,
) -> None:
    # Written at write time, over HTTP.
    assert (
        await member.client.post(
            "/api/pages",
            json={"name": "Same Fields", "slug": "same-fields", "visibility": "internal"},
        )
    ).status_code == 200
    async with db.begin() as session:
        session.add(
            Event(
                creator_sub=member.sub,
                policy=RegistrationPolicy.open,
                name="Same Fields",
                place="Hall",
                start_datetime=datetime(2030, 1, 1, tzinfo=timezone.utc),
                end_datetime=datetime(2030, 1, 2, tzinfo=timezone.utc),
                description="an event",
                type=EventType.social,
                status=EventStatus.approved,
                tag=EventTag.regular,
            )
        )
        session.add(
            Course(catalog_id="c1", course_code="SAME 1", level="UG", school="SSH", term="FA")
        )
        session.add(GradeReport(course_code="SAME 1", course_title="Same", term="FA2025"))
        course_info = CourseInfo(
            code="SAME 1",
            title="Same",
            description="Same curriculum",
            syllabus={"descriptions": {"en": "Same curriculum"}},
        )
        session.add(course_info)
        await session.flush()
        await refresh_course_chunks(session, [course_info])
    # The event, the course and the harness users were inserted directly, so index them as the
    # service does, from the stored rows.
    async with db() as session:
        for index in ALL_MEILISEARCH_INDEXES:
            if index.uid != "pages":
                rows = (await session.execute(select(index.model))).scalars().all()
                await index.upsert_many(app.state.meilisearch_client, rows)
    await search_settled()
    at_write_time = {
        index.uid: await _documents(app, index.uid) for index in ALL_MEILISEARCH_INDEXES
    }

    await bootstrap.rebuild_indexes(
        app.state.meilisearch_client, app.state.db_manager, ALL_MEILISEARCH_INDEXES
    )

    rebuilt = {index.uid: await _documents(app, index.uid) for index in ALL_MEILISEARCH_INDEXES}
    assert rebuilt == at_write_time
    assert all(rebuilt[uid] for uid in rebuilt)
    # Filter facets travel in the document without being searched.
    (page,) = rebuilt["pages"].values()
    assert page["visibility"] == PageVisibility.internal.value
    (event,) = rebuilt["events"].values()
    assert event["status"] == "approved"
