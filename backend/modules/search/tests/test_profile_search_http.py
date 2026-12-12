"""People are findable in search when their Profile allows it (#440, #454).

A Profile is a Source of kind `profile`, found by name, handle, and bio,
returning `bio` as its search snippet, and gated by `visible_to`.
Curated `page_templates` are never indexed or returned in search.
"""

from collections.abc import Awaitable, Callable

import pytest
from backend.modules.pages.models import PageTemplate
from backend.tests.harness import Viewer
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

Settled = Callable[[], Awaitable[None]]


async def _search_people(viewer: Viewer, q: str) -> list[dict]:
    response = await viewer.client.get("/api/search/results", params={"q": q, "kind": "profile"})
    assert response.status_code == 200, response.text
    return response.json()["results"]


async def _write_profile(
    viewer: Viewer, handle: str, visibility: str, bio: str | None = None
) -> None:
    payload: dict[str, object] = {
        "handle": handle,
        "visibility": visibility,
        "publication_version": "profile-v1",
    }
    if bio is not None:
        payload["bio"] = bio
    response = await viewer.client.patch("/api/me/profile", json=payload)
    assert response.status_code == 200, response.text


@pytest.mark.asyncio
async def test_a_public_profile_is_found_by_name_handle_and_bio_with_snippet(
    guest: Viewer,
    owner: Viewer,
    search_settled: Settled,
) -> None:
    await _write_profile(
        owner,
        "quokka-owner",
        "public",
        bio="Optics researcher building campus utilities.",
    )
    await search_settled()

    expected = {f"profile:{owner.sub}"}
    assert {r["id"] for r in await _search_people(guest, "Owner")} == expected
    assert {r["id"] for r in await _search_people(guest, "quokka-owner")} == expected
    bio_hits = await _search_people(guest, "Optics")
    assert {r["id"] for r in bio_hits} == expected
    assert bio_hits[0]["snippet"]["text"] == "Optics researcher building campus utilities."


@pytest.mark.asyncio
async def test_a_public_profile_result_links_to_its_profile_page(
    guest: Viewer, owner: Viewer, search_settled: Settled
) -> None:
    await _write_profile(owner, "quokka-owner", "public", bio="Robotics builder")
    await search_settled()

    [result] = await _search_people(guest, "quokka")

    assert result["kind"] == "profile"
    assert result["url"] == "https://my.nuspace.kz/u/quokka-owner"
    assert result["visibility"] is None
    assert result["snippet"]["text"] == "Robotics builder"


@pytest.mark.asyncio
async def test_an_internal_profile_is_found_only_by_members(
    guest: Viewer,
    member: Viewer,
    banned_member: Viewer,
    owner: Viewer,
    site_admin: Viewer,
    search_settled: Settled,
) -> None:
    await _write_profile(owner, "quokka-owner", "internal")
    await search_settled()

    expected = {f"profile:{owner.sub}"}
    assert {r["id"] for r in await _search_people(member, "Owner")} == expected
    assert {r["id"] for r in await _search_people(site_admin, "Owner")} == expected
    assert {r["id"] for r in await _search_people(owner, "Owner")} == expected
    assert await _search_people(guest, "Owner") == []
    assert await _search_people(banned_member, "Owner") == []


@pytest.mark.asyncio
async def test_a_private_profile_is_found_by_its_person_and_no_one_else(
    guest: Viewer,
    member: Viewer,
    banned_member: Viewer,
    owner: Viewer,
    search_settled: Settled,
) -> None:
    await _write_profile(owner, "quokka-owner", "private")
    await search_settled()

    expected = {f"profile:{owner.sub}"}
    assert {r["id"] for r in await _search_people(owner, "Owner")} == expected
    assert await _search_people(guest, "Owner") == []
    assert await _search_people(member, "Owner") == []
    assert await _search_people(banned_member, "Owner") == []


@pytest.mark.asyncio
async def test_curated_page_templates_never_appear_in_search(
    db: async_sessionmaker[AsyncSession],
    member: Viewer,
    search_settled: Settled,
) -> None:
    async with db.begin() as session:
        session.add(
            PageTemplate(
                slug="zephyr-starter",
                name="Zephyr Starter",
                description="Unique zephyrus template copy",
                page_content={
                    "content": [{"type": "Heading", "props": {"id": "h", "text": "Zephyrus"}}],
                    "root": {},
                },
                is_active=True,
            )
        )
    await search_settled()

    resp = await member.client.get("/api/search/results", params={"q": "zephyrus"})
    assert resp.status_code == 200
    assert resp.json()["results"] == []


@pytest.mark.asyncio
async def test_an_old_profile_document_without_consent_does_not_count_as_a_match(
    app, owner: Viewer, member: Viewer, search_settled: Settled
) -> None:
    response = await app.state.meilisearch_client.post(
        "/indexes/users/documents",
        json=[
            {
                "id": owner.sub,
                "sub": owner.sub,
                "handle": "old-profile",
                "name": "LegacyQuokka",
                "surname": "Test",
                "profile_visibility": "internal",
            }
        ],
    )
    response.raise_for_status()
    await search_settled()

    search = await member.client.get(
        "/api/search/results", params={"q": "LegacyQuokka", "kind": "profile"}
    )
    assert search.status_code == 200
    assert search.json()["estimated_total"] == 0
    assert search.json()["results"] == []
