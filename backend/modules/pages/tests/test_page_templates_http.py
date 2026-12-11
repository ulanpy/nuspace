"""Curated Page Templates and `/create` Page filtering over HTTP (#454)."""

import pytest
from backend.modules.pages.models import PageTemplate, PageVisibility
from backend.tests.harness import Viewer
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker


@pytest.mark.asyncio
async def test_page_templates_list_orders_active_only_and_is_public(
    db: async_sessionmaker[AsyncSession],
    guest: Viewer,
    member: Viewer,
    banned_member: Viewer,
) -> None:
    async with db.begin() as session:
        session.add_all(
            [
                PageTemplate(
                    slug="event-landing",
                    name="Event Landing",
                    description="Schedule and RSVP",
                    page_content={
                        "content": [{"type": "Heading", "props": {"id": "h1", "text": "Event"}}],
                        "root": {},
                    },
                    thumbnail="/assets/event.svg",
                    sort_order=2,
                    is_active=True,
                ),
                PageTemplate(
                    slug="student-club",
                    name="Student Club",
                    description="Hero banner and officer list",
                    page_content={
                        "content": [
                            {"type": "Hero", "props": {"id": "hero", "title": "Club title"}}
                        ],
                        "root": {},
                    },
                    thumbnail=None,
                    sort_order=1,
                    is_active=True,
                ),
                PageTemplate(
                    slug="hidden-draft",
                    name="Hidden Draft",
                    description="Not ready",
                    page_content={"content": [], "root": {}},
                    sort_order=0,
                    is_active=False,
                ),
            ]
        )

    for viewer in (guest, member, banned_member):
        resp = await viewer.client.get("/api/page-templates")
        assert resp.status_code == 200
        items = resp.json()["items"]
        assert [item["slug"] for item in items] == ["student-club", "event-landing"]
        assert items[0]["thumbnail"] is None
        assert items[1]["thumbnail"] == "/assets/event.svg"
        # List omits heavy page_content
        assert "page_content" not in items[0]


@pytest.mark.asyncio
async def test_page_template_detail_returns_content_and_404s_when_inactive_or_missing(
    db: async_sessionmaker[AsyncSession],
    guest: Viewer,
) -> None:
    starter = {
        "content": [{"type": "Hero", "props": {"id": "hero", "title": "Club title"}}],
        "root": {"props": {"accentColor": "#1d4ed8"}},
    }
    async with db.begin() as session:
        session.add_all(
            [
                PageTemplate(
                    slug="student-club",
                    name="Student Club",
                    description="Club starter",
                    page_content=starter,
                    sort_order=1,
                    is_active=True,
                ),
                PageTemplate(
                    slug="retired-tpl",
                    name="Retired",
                    page_content=starter,
                    sort_order=2,
                    is_active=False,
                ),
            ]
        )

    ok = await guest.client.get("/api/page-templates/student-club")
    assert ok.status_code == 200
    assert ok.json()["page_content"] == starter
    assert ok.json()["name"] == "Student Club"

    assert (await guest.client.get("/api/page-templates/retired-tpl")).status_code == 404
    assert (await guest.client.get("/api/page-templates/no-such-template")).status_code == 404


@pytest.mark.asyncio
async def test_create_page_persists_description_and_template_content(
    member: Viewer,
) -> None:
    starter = {
        "content": [{"type": "Heading", "props": {"id": "h", "text": "Club title"}}],
        "root": {},
    }
    created = await member.client.post(
        "/api/pages",
        json={
            "name": "Robotics Club",
            "description": "Weekly hardware build nights.",
            "slug": "robotics-club",
            "page_content": starter,
            "content_text": "Club title",
        },
    )
    assert created.status_code == 200
    body = created.json()
    assert body["visibility"] == "public"
    assert body["description"] == "Weekly hardware build nights."
    assert body["page_content"] == starter

    fetched = await member.client.get("/api/pages/robotics-club")
    assert fetched.status_code == 200
    assert fetched.json()["description"] == "Weekly hardware build nights."
    assert fetched.json()["page_content"] == starter


@pytest.mark.asyncio
async def test_has_content_filters_out_empty_pages_with_honest_totals_and_keyword_filter(
    make_page, member: Viewer, owner: Viewer
) -> None:
    await make_page(
        owner=owner,
        slug="empty-dict",
        name="Empty Alpha",
        visibility=PageVisibility.public,
        page_content={},
    )
    await make_page(
        owner=owner,
        slug="empty-array",
        name="Empty Alpha Two",
        visibility=PageVisibility.public,
        page_content={"content": [], "root": {}},
    )
    await make_page(
        owner=owner,
        slug="filled-one",
        name="Alpha Filled",
        visibility=PageVisibility.public,
        page_content={
            "content": [{"type": "Text", "props": {"id": "t", "text": "Hi"}}],
            "root": {},
        },
    )
    await make_page(
        owner=owner,
        slug="filled-two",
        name="Beta Filled",
        visibility=PageVisibility.internal,
        page_content={
            "content": [{"type": "Text", "props": {"id": "t", "text": "Yo"}}],
            "root": {},
        },
    )
    await make_page(
        owner=owner,
        slug="private-filled",
        name="Alpha Secret",
        visibility=PageVisibility.private,
        page_content={
            "content": [{"type": "Text", "props": {"id": "t", "text": "Secret"}}],
            "root": {},
        },
    )

    browsable = await member.client.get(
        "/api/pages", params={"has_content": "true", "size": 1, "page": 1}
    )
    assert browsable.status_code == 200
    assert browsable.json()["total"] == 2
    assert browsable.json()["total_pages"] == 2
    assert browsable.json()["has_next"] is True

    kw = await member.client.get(
        "/api/pages", params={"has_content": "true", "keyword": "alpha"}
    )
    assert kw.status_code == 200
    assert [item["slug"] for item in kw.json()["items"]] == ["filled-one"]
    assert kw.json()["total"] == 1

    mine_kw = await owner.client.get(
        "/api/pages/mine",
        params={"role": "owner", "has_content": "true", "keyword": "alpha"},
    )
    assert mine_kw.status_code == 200
    assert {item["slug"] for item in mine_kw.json()["items"]} == {"filled-one", "private-filled"}
    assert mine_kw.json()["total"] == 2
