"""Structured Profiles over HTTP: `/me/profile`, `/profiles/{handle}`, and `/profiles`."""

import pytest
from backend.modules.auth.models import User, UserRole
from backend.modules.pages.models import PageVisibility
from backend.tests.harness import VIEWER_KINDS, Viewer
from sqlalchemy import delete, update

# --- The viewer's own settings ---------------------------------------------------


@pytest.mark.asyncio
async def test_a_new_profile_has_auto_handle_and_private_visibility(member: Viewer) -> None:
    response = await member.client.get("/api/me/profile")

    assert response.status_code == 200
    assert response.json() == {
        "handle": "test-member",
        "visibility": "private",
        "publication_version": "profile-v1",
        "publication_decision_pending": True,
        "bio": None,
        "links": [],
        "picture": None,
        "banner": None,
    }


@pytest.mark.asyncio
async def test_a_guest_has_no_profile_settings(guest: Viewer) -> None:
    response = await guest.client.get("/api/me/profile")

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_the_old_profile_content_endpoint_is_gone(app, member: Viewer) -> None:
    assert "/api/me/profile/content" not in app.openapi()["paths"]
    response = await member.client.put("/api/me/profile/content", json={"content": {"root": {}}})

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_a_member_updates_handle_visibility_bio_and_links(member: Viewer) -> None:
    links = [
        {"label": "GitHub", "url": "https://github.com/aigerim"},
        {"label": "Blog", "url": "http://aigerim.dev/notes"},
    ]
    response = await member.client.patch(
        "/api/me/profile",
        json={
            "handle": "aigerim-b",
            "visibility": "public",
            "publication_version": "profile-v1",
            "bio": "  Competitive programmer & builder.  ",
            "links": links,
        },
    )

    assert response.status_code == 200
    assert response.json() == {
        "handle": "aigerim-b",
        "visibility": "public",
        "publication_version": "profile-v1",
        "publication_decision_pending": False,
        "bio": "Competitive programmer & builder.",
        "links": links,
        "picture": None,
        "banner": None,
    }
    assert (await member.client.get("/api/me/profile")).json()["handle"] == "aigerim-b"

    # Blank bio clears back to None.
    cleared = await member.client.patch("/api/me/profile", json={"bio": "   "})
    assert cleared.status_code == 200
    assert cleared.json()["bio"] is None


@pytest.mark.asyncio
async def test_a_handle_someone_else_holds_is_a_conflict(member: Viewer, owner: Viewer) -> None:
    await owner.client.patch("/api/me/profile", json={"handle": "aigerim-b"})

    response = await member.client.patch("/api/me/profile", json={"handle": "aigerim-b"})

    assert response.status_code == 409
    assert (await member.client.get("/api/me/profile")).json()["handle"] == "test-member"


@pytest.mark.asyncio
async def test_saving_your_own_handle_again_is_not_a_conflict(member: Viewer) -> None:
    await member.client.patch("/api/me/profile", json={"handle": "aigerim-b"})

    response = await member.client.patch("/api/me/profile", json={"handle": "aigerim-b"})

    assert response.status_code == 200


@pytest.mark.asyncio
async def test_clearing_handle_or_links_to_null_is_refused(member: Viewer) -> None:
    assert (await member.client.patch("/api/me/profile", json={"handle": None})).status_code == 422
    assert (await member.client.patch("/api/me/profile", json={"links": None})).status_code == 422
    assert (await member.client.get("/api/me/profile")).json()["handle"] == "test-member"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "handle",
    [
        # The my host's own words.
        "account",
        "pages",
        "profile",
        "people",
        "discover",
        "create",
        "p",
        "t",
        "u",
        # The slug list's.
        "admin",
        "settings",
        # The slug rules.
        "Aigerim",
        "aigerim_b",
        "-aigerim",
        "ai",
        "a" * 51,
    ],
)
async def test_a_reserved_or_malformed_handle_is_refused(member: Viewer, handle: str) -> None:
    response = await member.client.patch("/api/me/profile", json={"handle": handle})

    assert response.status_code == 422
    assert (await member.client.get("/api/me/profile")).json()["handle"] == "test-member"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "payload",
    [
        {"bio": "x" * 501},
        {"links": [{"label": f"L{i}", "url": f"https://example.com/{i}"} for i in range(11)]},
        {"links": [{"label": "   ", "url": "https://example.com"}]},
        {"links": [{"label": "XSS", "url": "javascript:alert(1)"}]},
        {"links": [{"label": "FTP", "url": "ftp://example.com/file"}]},
        {"links": [{"label": "NoHost", "url": "https://"}]},
    ],
)
async def test_invalid_bio_or_links_are_refused(member: Viewer, payload: dict) -> None:
    response = await member.client.patch("/api/me/profile", json=payload)

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_a_renamed_handle_frees_the_old_one(member: Viewer, owner: Viewer) -> None:
    await owner.client.patch(
        "/api/me/profile",
        json={"handle": "aigerim-b", "visibility": "public", "publication_version": "profile-v1"},
    )
    await owner.client.patch("/api/me/profile", json={"handle": "aigerim-bek"})

    # No redirect is kept: the old address is simply gone, and free.
    assert (await member.client.get("/api/profiles/aigerim-b")).status_code == 404
    assert (await member.client.get("/api/profiles/aigerim-bek")).status_code == 200
    claimed = await member.client.patch("/api/me/profile", json={"handle": "aigerim-b"})
    assert claimed.status_code == 200


# --- Reading /u/<handle> -----------------------------------------------------------

# `owner` is the person whose profile it is: the record's only manager.
READERS = {
    PageVisibility.public: set(VIEWER_KINDS),
    PageVisibility.internal: {"member", "owner", "page_admin", "site_admin"},
    PageVisibility.private: {"owner", "site_admin"},
}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("tier", "kind", "reads"),
    [
        pytest.param(tier, kind, kind in READERS[tier], id=f"{tier.value}-{kind}")
        for tier in PageVisibility
        for kind in VIEWER_KINDS
    ],
)
async def test_reading_a_profile_by_handle(
    viewers: dict[str, Viewer], tier: PageVisibility, kind: str, reads: bool
) -> None:
    await viewers["owner"].client.patch(
        "/api/me/profile",
        json={"handle": "aigerim-b", "visibility": tier.value, "publication_version": "profile-v1"},
    )

    response = await viewers[kind].client.get("/api/profiles/aigerim-b")

    if reads:
        assert response.status_code == 200
        body = response.json()
        assert body["handle"] == "aigerim-b"
        assert body["is_private"] is False
        assert body["can_edit"] == (kind == "owner")
    else:
        missing = await viewers[kind].client.get("/api/profiles/nonexistent-handle")
        assert response.status_code == missing.status_code == 404
        assert response.json() == missing.json() == {"detail": "Profile not found"}
        assert response.headers["cache-control"] == missing.headers["cache-control"]


@pytest.mark.asyncio
async def test_unknown_profile_handle_returns_404(guest: Viewer) -> None:
    response = await guest.client.get("/api/profiles/does-not-exist-handle")
    assert response.status_code == 404
    assert response.json() == {"detail": "Profile not found"}


@pytest.mark.asyncio
async def test_a_new_profile_defaults_to_private(viewers: dict[str, Viewer]) -> None:
    readers = set()
    for kind, viewer in viewers.items():
        resp = await viewer.client.get("/api/profiles/test-owner")
        if resp.status_code == 200 and not resp.json()["is_private"]:
            readers.add(kind)

    assert readers == {"owner", "site_admin"}


@pytest.mark.asyncio
async def test_the_identity_header_is_read_from_users_at_request_time(
    db, member: Viewer, owner: Viewer
) -> None:
    await owner.client.patch(
        "/api/me/profile",
        json={
            "handle": "aigerim-b",
            "visibility": "public",
            "publication_version": "profile-v1",
            "bio": "Optics lab",
            "links": [{"label": "Web", "url": "https://aigerim.kz"}],
        },
    )
    async with db.begin() as session:
        await session.execute(
            update(User)
            .where(User.sub == owner.sub)
            .values(
                name="Aigerim",
                surname="Bekova",
                picture="https://example.com/a.png",
                role=UserRole.capo,
            )
        )

    body = (await member.client.get("/api/profiles/aigerim-b")).json()

    assert body == {
        "handle": "aigerim-b",
        "name": "Aigerim",
        "surname": "Bekova",
        "bio": "Optics lab",
        "links": [{"label": "Web", "url": "https://aigerim.kz"}],
        "picture": "https://example.com/a.png",
        "banner": None,
        "pages": [],
        "can_edit": False,
        "is_private": False,
    }


@pytest.mark.asyncio
async def test_profile_owned_pages_are_filtered_independently_by_visible_to(
    make_page, viewers: dict[str, Viewer]
) -> None:
    owner = viewers["owner"]
    await owner.client.patch(
        "/api/me/profile",
        json={"handle": "aigerim-b", "visibility": "public", "publication_version": "profile-v1"},
    )
    await make_page(
        owner=owner, slug="pub-page", name="Public Page", visibility=PageVisibility.public
    )
    await make_page(
        owner=owner, slug="nu-page", name="Members Page", visibility=PageVisibility.internal
    )
    await make_page(
        owner=owner,
        admins=(viewers["page_admin"],),
        slug="priv-page",
        name="Private Page",
        visibility=PageVisibility.private,
    )

    guest_slugs = {
        p["slug"]
        for p in (await viewers["guest"].client.get("/api/profiles/aigerim-b")).json()["pages"]
    }
    member_slugs = {
        p["slug"]
        for p in (await viewers["member"].client.get("/api/profiles/aigerim-b")).json()["pages"]
    }
    admin_slugs = {
        p["slug"]
        for p in (await viewers["page_admin"].client.get("/api/profiles/aigerim-b")).json()["pages"]
    }
    owner_slugs = {
        p["slug"] for p in (await owner.client.get("/api/profiles/aigerim-b")).json()["pages"]
    }

    assert guest_slugs == {"pub-page"}
    assert member_slugs == {"pub-page", "nu-page"}
    assert admin_slugs == {"pub-page", "nu-page", "priv-page"}
    assert owner_slugs == {"pub-page", "nu-page", "priv-page"}

    # Setting Profile to private still leaves public Pages readable directly.
    await owner.client.patch("/api/me/profile", json={"visibility": "private"})
    private_resp = await viewers["guest"].client.get("/api/profiles/aigerim-b")
    assert private_resp.status_code == 404
    assert private_resp.json() == {"detail": "Profile not found"}
    assert (await viewers["guest"].client.get("/api/pages/pub-page")).status_code == 200


@pytest.mark.asyncio
async def test_deleting_the_account_deletes_the_profile(
    db, make_page, member: Viewer, owner: Viewer
) -> None:
    await make_page(owner=owner, admins=(member,), slug="chess-club")
    await owner.client.patch(
        "/api/me/profile",
        json={"handle": "aigerim-b", "visibility": "public", "publication_version": "profile-v1"},
    )
    assert (await member.client.get("/api/profiles/aigerim-b")).status_code == 200

    async with db.begin() as session:
        await session.execute(delete(User).where(User.sub == owner.sub))

    assert (await member.client.get("/api/profiles/aigerim-b")).status_code == 404
    claimed = await member.client.patch("/api/me/profile", json={"handle": "aigerim-b"})
    assert claimed.status_code == 200


# --- The people directory at my.nuspace.kz/people ----------------------------------

LISTED = {
    "guest": {"pub-person"},
    "banned_member": {"pub-person"},
    "member": {"pub-person", "nu-person"},
    "owner": {"pub-person", "nu-person"},
    "page_admin": {"pub-person", "nu-person"},
    "site_admin": {"pub-person", "nu-person", "priv-person", "test-page-admin", "test-site-admin"},
}


async def _three_people(viewers: dict[str, Viewer]) -> None:
    for kind, handle, tier in (
        ("owner", "pub-person", "public"),
        ("member", "nu-person", "internal"),
        ("banned_member", "priv-person", "private"),
    ):
        # Update via DB or PATCH; banned_member cannot call /me/profile so set via PATCH before/DB
        if kind == "banned_member":
            continue
        await viewers[kind].client.patch(
            "/api/me/profile",
            json={"handle": handle, "visibility": tier, "publication_version": "profile-v1"},
        )


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", VIEWER_KINDS)
async def test_the_directory_lists_what_the_viewer_may_open(
    db, viewers: dict[str, Viewer], kind: str
) -> None:
    await _three_people(viewers)
    async with db.begin() as session:
        await session.execute(
            update(User)
            .where(User.sub == viewers["banned_member"].sub)
            .values(handle="priv-person", profile_visibility=PageVisibility.private)
        )

    body = (await viewers[kind].client.get("/api/profiles")).json()

    assert {item["handle"] for item in body["items"]} == LISTED[kind]
    assert body["total"] == len(LISTED[kind])
    for item in body["items"]:
        opened = await viewers[kind].client.get(f"/api/profiles/{item['handle']}")
        assert opened.status_code == 200


@pytest.mark.asyncio
async def test_the_directory_searches_name_handle_and_bio(db, viewers: dict[str, Viewer]) -> None:
    await viewers["owner"].client.patch(
        "/api/me/profile",
        json={
            "handle": "pub-person",
            "visibility": "public",
            "publication_version": "profile-v1",
            "bio": "Astrophysics lab",
        },
    )
    async with db.begin() as session:
        await session.execute(
            update(User)
            .where(User.sub == viewers["owner"].sub)
            .values(name="Zhanibek", surname="Orazov")
        )
    guest = viewers["guest"].client

    async def found(keyword: str) -> list[str]:
        body = (await guest.get("/api/profiles", params={"keyword": keyword})).json()
        return [item["handle"] for item in body["items"]]

    assert await found("zhanibek") == ["pub-person"]
    assert await found("pub-per") == ["pub-person"]
    assert await found("astrophysics") == ["pub-person"]
    assert await found("zhanibek orazov") == ["pub-person"]
    assert await found("nobody-by-this") == []
    # A search never widens what a viewer may open (private test-member).
    assert await found("test-member") == []


@pytest.mark.asyncio
async def test_publication_requires_a_current_notice_and_confirmed_handle(
    db, member: Viewer, owner: Viewer
) -> None:
    for payload in (
        {"visibility": "internal", "handle": "owner-choice"},
        {"visibility": "internal", "handle": "owner-choice", "publication_version": "obsolete"},
        {"visibility": "public", "publication_version": "profile-v1"},
    ):
        assert (await owner.client.patch("/api/me/profile", json=payload)).status_code == 422
    assert (await member.client.get("/api/profiles/test-owner")).status_code == 404

    response = await owner.client.patch(
        "/api/me/profile",
        json={
            "visibility": "internal",
            "handle": "owner-choice",
            "publication_version": "profile-v1",
        },
    )
    assert response.status_code == 200
    assert response.json()["publication_decision_pending"] is False
    assert (await member.client.get("/api/profiles/owner-choice")).status_code == 200

    async with db() as session:
        account = await session.get(User, owner.sub)
        assert account is not None
        assert account.profile_publication_version == "profile-v1"
        assert account.profile_publication_decided_at is not None

    response = await owner.client.patch(
        "/api/me/profile",
        json={"visibility": "private", "publication_version": "profile-v1"},
    )
    assert response.status_code == 200
    hidden = await member.client.get("/api/profiles/owner-choice")
    assert hidden.status_code == 404
    assert hidden.headers["cache-control"] == "private, no-store"
