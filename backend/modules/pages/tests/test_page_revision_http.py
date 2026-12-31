"""Optimistic concurrency on `PATCH /api/pages/{slug}`, over HTTP (#458).

A write that carries the `base_revision` it read only lands if the Page is still
at that revision. A write without one still lands, so older clients keep working.
"""

import pytest
from backend.tests.harness import Viewer


async def _read(viewer: Viewer, slug: str = "chess-club") -> dict:
    response = await viewer.client.get(f"/api/pages/{slug}")
    assert response.status_code == 200
    return response.json()


@pytest.mark.asyncio
async def test_a_new_page_starts_at_revision_1(owner: Viewer, make_page) -> None:
    await make_page(owner=owner, slug="chess-club")

    assert (await _read(owner))["revision"] == 1


@pytest.mark.asyncio
async def test_a_matching_base_revision_saves_and_bumps(owner: Viewer, make_page) -> None:
    await make_page(owner=owner, slug="chess-club")

    response = await owner.client.patch(
        "/api/pages/chess-club",
        json={"page_content": {"content": []}, "base_revision": 1},
    )

    assert response.status_code == 200
    assert response.json()["revision"] == 2
    assert (await _read(owner))["revision"] == 2


@pytest.mark.asyncio
async def test_the_response_revision_chains_into_the_next_save(owner: Viewer, make_page) -> None:
    await make_page(owner=owner, slug="chess-club")

    first = await owner.client.patch(
        "/api/pages/chess-club", json={"name": "First Name", "base_revision": 1}
    )
    second = await owner.client.patch(
        "/api/pages/chess-club",
        json={"name": "Second Name", "base_revision": first.json()["revision"]},
    )

    assert second.status_code == 200
    assert second.json()["revision"] == 3
    assert second.json()["name"] == "Second Name"


@pytest.mark.asyncio
async def test_a_stale_base_revision_is_a_409_and_changes_nothing(
    owner: Viewer, page_admin: Viewer, make_page
) -> None:
    await make_page(owner=owner, admins=(page_admin,), slug="chess-club", name="Chess Club")
    # Someone else saves first, moving the Page to revision 2.
    first = await page_admin.client.patch(
        "/api/pages/chess-club", json={"name": "Chess Club v2", "base_revision": 1}
    )
    assert first.status_code == 200

    stale = await owner.client.patch(
        "/api/pages/chess-club",
        json={"name": "Lost Update", "page_content": {"content": []}, "base_revision": 1},
    )

    assert stale.status_code == 409
    detail = stale.json()["detail"]
    assert detail["code"] == "page_revision_conflict"
    assert detail["current_revision"] == 2
    assert detail["message"]
    after = await _read(owner)
    assert after["name"] == "Chess Club v2"
    assert after["page_content"] == {}
    assert after["revision"] == 2


@pytest.mark.asyncio
async def test_a_conflict_does_not_touch_the_search_index(
    guest: Viewer, member: Viewer, search_settled
) -> None:
    created = await member.client.post(
        "/api/pages", json={"name": "Quantum Chess", "slug": "quantum-chess"}
    )
    assert created.status_code == 200
    ok = await member.client.patch(
        "/api/pages/quantum-chess",
        json={"name": "Zebra Chess", "base_revision": created.json()["revision"]},
    )
    assert ok.status_code == 200

    stale = await member.client.patch(
        "/api/pages/quantum-chess",
        json={"name": "Walrus Chess", "base_revision": created.json()["revision"]},
    )

    assert stale.status_code == 409
    await search_settled()
    found = await guest.client.get("/api/pages", params={"keyword": "Walrus"})
    assert found.status_code == 200
    assert found.json()["items"] == []
    kept = await guest.client.get("/api/pages", params={"keyword": "Zebra"})
    assert [item["slug"] for item in kept.json()["items"]] == ["quantum-chess"]


@pytest.mark.asyncio
async def test_no_base_revision_still_saves_and_bumps(owner: Viewer, make_page) -> None:
    await make_page(owner=owner, slug="chess-club")

    response = await owner.client.patch("/api/pages/chess-club", json={"name": "Renamed Club"})

    assert response.status_code == 200
    assert response.json()["revision"] == 2
    assert response.json()["name"] == "Renamed Club"


@pytest.mark.asyncio
async def test_a_stranger_cannot_use_a_revision_to_probe_a_page(
    member: Viewer, owner: Viewer, make_page
) -> None:
    await make_page(owner=owner, slug="chess-club")

    response = await member.client.patch(
        "/api/pages/chess-club", json={"name": "Hijack", "base_revision": 99}
    )

    assert response.status_code == 403
    assert (await _read(owner))["revision"] == 1


@pytest.mark.asyncio
async def test_a_hidden_page_is_still_not_found_with_a_revision(
    member: Viewer, owner: Viewer, make_page
) -> None:
    from backend.modules.pages.models import PageVisibility

    await make_page(owner=owner, slug="chess-club", visibility=PageVisibility.private)

    response = await member.client.patch(
        "/api/pages/chess-club", json={"name": "Peek", "base_revision": 1}
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_a_vote_does_not_bump_the_revision(owner: Viewer, member: Viewer, make_page) -> None:
    await make_page(owner=owner, slug="chess-club")

    voted = await member.client.put("/api/pages/chess-club/vote", json={"value": 1})
    assert voted.status_code == 200

    assert (await _read(owner))["revision"] == 1
    saved = await owner.client.patch(
        "/api/pages/chess-club", json={"name": "After Vote", "base_revision": 1}
    )
    assert saved.status_code == 200


@pytest.mark.asyncio
async def test_a_base_revision_below_1_is_rejected(owner: Viewer, make_page) -> None:
    await make_page(owner=owner, slug="chess-club")

    response = await owner.client.patch(
        "/api/pages/chess-club", json={"name": "Renamed Club", "base_revision": 0}
    )

    assert response.status_code == 422
