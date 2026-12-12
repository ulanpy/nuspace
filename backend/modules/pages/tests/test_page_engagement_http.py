"""HTTP integration tests for Page votes, saves, directory ranking, and profile items."""

from datetime import datetime, timedelta, timezone

import pytest
from backend.modules.pages.models import Page, PageVisibility
from backend.tests.harness import Viewer
from sqlalchemy import update


@pytest.mark.asyncio
async def test_guest_cannot_vote_save_or_list_saved(
    guest: Viewer, owner: Viewer, make_page
) -> None:
    await make_page(owner=owner, slug="chess-club", name="Chess Club")

    vote_res = await guest.client.put("/api/pages/chess-club/vote", json={"value": 1})
    assert vote_res.status_code == 401
    assert (await guest.client.put("/api/pages/chess-club/save")).status_code == 401
    assert (await guest.client.delete("/api/pages/chess-club/save")).status_code == 401
    assert (await guest.client.get("/api/pages/saved")).status_code == 401


@pytest.mark.asyncio
async def test_voting_lifecycle_aggregation_and_updated_at_stability(
    owner: Viewer, member: Viewer, make_page
) -> None:
    await make_page(owner=owner, slug="chess-club", name="Chess Club")

    before = (await member.client.get("/api/pages/chess-club")).json()
    assert before["vote_score"] == 0
    assert before["my_vote"] == 0

    # Upvote (+1)
    r1 = await member.client.put("/api/pages/chess-club/vote", json={"value": 1})
    assert r1.status_code == 200
    assert r1.json() == {"vote_score": 1, "my_vote": 1}

    # Idempotent repeat (+1 -> +1) does not double count
    r2 = await member.client.put("/api/pages/chess-club/vote", json={"value": 1})
    assert r2.status_code == 200
    assert r2.json() == {"vote_score": 1, "my_vote": 1}

    # Switch +1 -> -1 (-2 delta)
    r3 = await member.client.put("/api/pages/chess-club/vote", json={"value": -1})
    assert r3.status_code == 200
    assert r3.json() == {"vote_score": -1, "my_vote": -1}

    # Switch -1 -> +1 (+2 delta)
    r4 = await member.client.put("/api/pages/chess-club/vote", json={"value": 1})
    assert r4.status_code == 200
    assert r4.json() == {"vote_score": 1, "my_vote": 1}

    # Second user downvotes -> net 1 - 1 = 0 (self-voting allowed)
    r5 = await owner.client.put("/api/pages/chess-club/vote", json={"value": -1})
    assert r5.status_code == 200
    assert r5.json() == {"vote_score": 0, "my_vote": -1}

    # Clear vote (0) -> back to +1
    r6 = await owner.client.put("/api/pages/chess-club/vote", json={"value": 0})
    assert r6.status_code == 200
    assert r6.json() == {"vote_score": 1, "my_vote": 0}

    # Voting must never bump pages.updated_at
    after = (await member.client.get("/api/pages/chess-club")).json()
    assert after["vote_score"] == 1
    assert after["my_vote"] == 1
    assert after["updated_at"] == before["updated_at"]


@pytest.mark.asyncio
async def test_private_page_vote_and_save_follow_adr_0011(
    viewers: dict[str, Viewer], make_page
) -> None:
    await make_page(
        owner=viewers["owner"],
        admins=(viewers["page_admin"],),
        visibility=PageVisibility.private,
        slug="secret-club",
    )

    # Non-managers get 404 (never 403)
    assert (
        await viewers["member"].client.put("/api/pages/secret-club/vote", json={"value": 1})
    ).status_code == 404
    assert (
        await viewers["member"].client.put("/api/pages/secret-club/save")
    ).status_code == 404
    assert (
        await viewers["member"].client.delete("/api/pages/secret-club/save")
    ).status_code == 404

    # Owner and page admin can vote and save their private Page
    assert (
        await viewers["owner"].client.put("/api/pages/secret-club/vote", json={"value": 1})
    ).status_code == 200
    assert (
        await viewers["page_admin"].client.put("/api/pages/secret-club/save")
    ).status_code == 200


@pytest.mark.asyncio
async def test_saving_list_order_filters_and_visibility_tightening(
    owner: Viewer, member: Viewer, make_page
) -> None:
    await make_page(owner=owner, slug="first-page", name="First Page")
    await make_page(
        owner=owner,
        slug="second-page",
        name="Second Page",
        visibility=PageVisibility.internal,
    )

    assert (await member.client.put("/api/pages/first-page/save")).json() == {"is_saved": True}
    assert (await member.client.put("/api/pages/first-page/save")).json() == {"is_saved": True}
    assert (await member.client.put("/api/pages/second-page/save")).json() == {"is_saved": True}
    await member.client.put("/api/pages/second-page/vote", json={"value": 1})

    # Ordered most recently saved first
    saved_res = await member.client.get("/api/pages/saved")
    assert saved_res.status_code == 200
    saved_body = saved_res.json()
    assert saved_body["total"] == 2
    assert [item["slug"] for item in saved_body["items"]] == ["second-page", "first-page"]
    assert saved_body["items"][0]["is_saved"] is True
    assert saved_body["items"][0]["my_vote"] == 1
    assert saved_body["items"][0]["vote_score"] == 1
    assert saved_body["items"][1]["is_saved"] is True
    assert saved_body["items"][1]["my_vote"] == 0

    # Keyword & visibility filters
    filtered = await member.client.get(
        "/api/pages/saved", params={"keyword": "first", "visibility": "public"}
    )
    assert filtered.status_code == 200
    assert [item["slug"] for item in filtered.json()["items"]] == ["first-page"]

    # Tightening visibility to private hides it from the saver's list without deleting the save row
    await owner.client.patch("/api/pages/second-page", json={"visibility": "private"})
    after_private = await member.client.get("/api/pages/saved")
    assert after_private.status_code == 200
    assert after_private.json()["total"] == 1
    assert [item["slug"] for item in after_private.json()["items"]] == ["first-page"]

    # Restoring visibility brings the preserved bookmark back
    await owner.client.patch("/api/pages/second-page", json={"visibility": "public"})
    after_reopen = await member.client.get("/api/pages/saved")
    assert [item["slug"] for item in after_reopen.json()["items"]] == ["second-page", "first-page"]

    # Unsave (idempotent)
    assert (await member.client.delete("/api/pages/first-page/save")).json() == {"is_saved": False}
    assert (await member.client.delete("/api/pages/first-page/save")).json() == {"is_saved": False}
    final_saved = await member.client.get("/api/pages/saved")
    assert [item["slug"] for item in final_saved.json()["items"]] == ["second-page"]


@pytest.mark.asyncio
async def test_directory_ranking_and_profile_page_engagement(
    db, guest: Viewer, owner: Viewer, member: Viewer, make_page
) -> None:
    t0 = datetime(2026, 6, 1, 12, 0, tzinfo=timezone.utc)
    p_low = await make_page(owner=owner, slug="z-low", name="Alpha")
    p_tied_old = await make_page(owner=owner, slug="b-tied", name="Same Name")
    p_tied_new = await make_page(owner=owner, slug="a-tied", name="Same Name")
    p_high = await make_page(owner=owner, slug="top-page", name="Top Page")

    async with db.begin() as session:
        await session.execute(
            update(Page)
            .where(Page.id == p_low.id)
            .values(vote_score=-1, created_at=t0, updated_at=t0 + timedelta(hours=3))
        )
        await session.execute(
            update(Page)
            .where(Page.id == p_tied_old.id)
            .values(vote_score=2, created_at=t0, updated_at=t0 + timedelta(hours=1))
        )
        await session.execute(
            update(Page)
            .where(Page.id == p_tied_new.id)
            .values(vote_score=2, created_at=t0, updated_at=t0 + timedelta(hours=1))
        )
        await session.execute(
            update(Page)
            .where(Page.id == p_high.id)
            .values(vote_score=5, created_at=t0, updated_at=t0)
        )

    await member.client.put("/api/pages/top-page/save")
    await member.client.put("/api/pages/top-page/vote", json={"value": 1})

    directory = await member.client.get("/api/pages")
    assert directory.status_code == 200
    assert [item["slug"] for item in directory.json()["items"]] == [
        "top-page",
        "a-tied",
        "b-tied",
        "z-low",
    ]
    top_item = directory.json()["items"][0]
    assert top_item["vote_score"] == 6
    assert top_item["my_vote"] == 1
    assert top_item["is_saved"] is True
    assert top_item["owner_user"]["handle"]

    # Profile pages include engagement for signed-in viewer and neutral state for guest
    await owner.client.patch(
        "/api/me/profile",
        json={
            "handle": "owner-handle",
            "visibility": "public",
            "publication_version": "profile-v1",
        },
    )
    signed_profile = await member.client.get("/api/profiles/owner-handle")
    assert signed_profile.status_code == 200
    signed_by_slug = {item["slug"]: item for item in signed_profile.json()["pages"]}
    assert signed_by_slug["top-page"]["vote_score"] == 6
    assert signed_by_slug["top-page"]["my_vote"] == 1
    assert signed_by_slug["top-page"]["is_saved"] is True
    assert signed_by_slug["top-page"]["updated_at"]

    guest_profile = await guest.client.get("/api/profiles/owner-handle")
    assert guest_profile.status_code == 200
    guest_by_slug = {item["slug"]: item for item in guest_profile.json()["pages"]}
    assert guest_by_slug["top-page"]["vote_score"] == 6
    assert guest_by_slug["top-page"]["my_vote"] == 0
    assert guest_by_slug["top-page"]["is_saved"] is False
