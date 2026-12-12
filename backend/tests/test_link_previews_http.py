"""What a link-preview bot is handed for a path a host owns, through the real app (#454)."""

import re
from datetime import timedelta

import pytest

from backend.common.datetime_utils import utc_now
from backend.modules.events.models import (
    Event,
    EventStatus,
    EventType,
    RegistrationPolicy,
)
from backend.modules.pages.models import PageTemplate, PageVisibility
from backend.tests.harness import VIEWER_KINDS, Viewer

EVENTS = {"host": "events.nuspace.kz"}
MY = {"host": "my.nuspace.kz"}


def meta(html: str, prop: str) -> str | None:
    found = re.search(rf'<meta (?:property|name)="{re.escape(prop)}" content="([^"]*)"', html)
    return found.group(1) if found else None


@pytest.fixture
def make_event(db, owner: Viewer):
    async def _make_event(
        *, name: str = "Hack Night", status: EventStatus = EventStatus.approved
    ) -> Event:
        start = utc_now() + timedelta(days=3)
        async with db.begin() as session:
            event = Event(
                creator_sub=owner.sub,
                policy=RegistrationPolicy.open,
                name=name,
                place="C3 atrium",
                start_datetime=start,
                end_datetime=start + timedelta(hours=2),
                description="Build   something\nin one night.",
                type=EventType.academic,
                status=status,
            )
            session.add(event)
            await session.flush()
        return event

    return _make_event


@pytest.mark.asyncio
async def test_an_event_card_reads_the_id_from_the_path(guest: Viewer, make_event) -> None:
    event = await make_event()

    response = await guest.client.get(f"/api/og/{event.id}", headers=EVENTS)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert meta(response.text, "og:title") == "Hack Night"
    assert meta(response.text, "og:description") == "Build something in one night."
    assert meta(response.text, "og:type") == "event"
    assert meta(response.text, "og:site_name") == "Nuspace"
    assert meta(response.text, "og:url") == f"https://events.nuspace.kz/{event.id}"


@pytest.mark.asyncio
async def test_the_old_query_string_endpoint_is_gone(guest: Viewer, make_event) -> None:
    event = await make_event()

    response = await guest.client.get("/api/og/events", params={"id": event.id}, headers=EVENTS)

    assert "Hack Night" not in response.text


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", VIEWER_KINDS)
async def test_an_event_nobody_may_read_gets_the_generic_card(
    viewers: dict[str, Viewer], make_event, kind: str
) -> None:
    event = await make_event(name="Secret Plans", status=EventStatus.pending)

    response = await viewers[kind].client.get(f"/api/og/{event.id}", headers=EVENTS)

    assert response.status_code == 200
    assert ("Secret Plans" in response.text) == (kind in ("owner", "site_admin"))
    if "Secret Plans" not in response.text:
        assert meta(response.text, "og:title") == "Nuspace"


@pytest.mark.asyncio
async def test_a_missing_event_gets_the_generic_card(guest: Viewer) -> None:
    response = await guest.client.get("/api/og/999999", headers=EVENTS)

    assert response.status_code == 200
    assert meta(response.text, "og:site_name") == "Nuspace"
    assert meta(response.text, "og:url") == "https://events.nuspace.kz/999999"


@pytest.mark.asyncio
async def test_an_events_root_is_the_generic_card(guest: Viewer) -> None:
    response = await guest.client.get("/api/og/", headers=EVENTS)

    assert response.status_code == 200
    assert meta(response.text, "og:title") == "Nuspace"
    assert meta(response.text, "og:url") == "https://events.nuspace.kz/"


@pytest.mark.asyncio
async def test_retired_pages_host_is_no_longer_matched(
    guest: Viewer, owner: Viewer, make_page
) -> None:
    await make_page(owner=owner, slug="chess-club", name="Royal Chess Society")

    response = await guest.client.get("/api/og/chess-club", headers={"host": "pages.nuspace.kz"})

    assert response.status_code == 200
    assert "Royal Chess Society" not in response.text
    # Unknown Host falls back to apex canonical URL
    assert meta(response.text, "og:url") == "https://nuspace.kz/chess-club"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("path", "host", "title"),
    [
        ("/api/og/", "nuspace.kz", "Nuspace"),
        ("/api/og/about", "nuspace.kz", "About"),
        ("/api/og/privacy-policy", "nuspace.kz", "Privacy Policy"),
        ("/api/og/courses/audit", "courses.nuspace.kz", "Audit"),
        ("/api/og/p/chess-club", "my.nuspace.kz", "Chess Club"),
        ("/api/og/p/chess-club/settings", "nuspace.kz", "Settings"),
        ("/api/og/u/aiza", "my.nuspace.kz", "Aiza"),
    ],
)
async def test_any_other_owned_path_gets_a_generic_card(
    guest: Viewer, path: str, host: str, title: str
) -> None:
    response = await guest.client.get(path, headers={"host": host})

    assert response.status_code == 200
    assert meta(response.text, "og:title") == title
    assert meta(response.text, "og:site_name") == "Nuspace"
    assert meta(response.text, "og:url") == f"https://{host}{path.removeprefix('/api/og')}"
    assert meta(response.text, "twitter:card") == "summary"


@pytest.mark.asyncio
async def test_a_path_is_escaped_into_the_card(guest: Viewer) -> None:
    response = await guest.client.get("/api/og/%22%3E%3Cscript%3Ex%3C/script%3E")

    assert response.status_code == 200
    assert "<script>" not in response.text


@pytest.mark.asyncio
async def test_the_canonical_url_never_repeats_the_query_string(guest: Viewer) -> None:
    """An admin-invite link is `my.nuspace.kz/p/<slug>?admin=<token>`."""
    response = await guest.client.get(
        "/api/og/p/chess-club", params={"admin": "s3cret"}, headers=MY
    )

    assert "s3cret" not in response.text
    assert meta(response.text, "og:url") == "https://my.nuspace.kz/p/chess-club"


@pytest.mark.asyncio
async def test_the_canonical_host_cannot_be_forged(guest: Viewer, make_event) -> None:
    event = await make_event()

    forged_host = await guest.client.get(f"/api/og/{event.id}", headers={"host": "evil.example"})
    forwarded = await guest.client.get(
        f"/api/og/{event.id}", headers={**EVENTS, "x-forwarded-host": "evil.example"}
    )

    assert meta(forged_host.text, "og:url") == f"https://nuspace.kz/{event.id}"
    assert "Hack Night" not in forged_host.text
    assert meta(forwarded.text, "og:url") == f"https://events.nuspace.kz/{event.id}"


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/api/og/p/chess-club", "/api/og/p/chess-club/"])
async def test_a_page_card_is_at_my_p_slug(
    guest: Viewer, owner: Viewer, make_page, path: str
) -> None:
    await make_page(
        owner=owner,
        slug="chess-club",
        name="Royal Chess Society",
        description="Blitz nights\nevery Tuesday.",
    )

    response = await guest.client.get(path, params={"admin": "s3cret"}, headers=MY)

    assert response.status_code == 200
    assert meta(response.text, "og:title") == "Royal Chess Society"
    assert meta(response.text, "og:description") == "Blitz nights every Tuesday."
    assert meta(response.text, "og:url") == "https://my.nuspace.kz/p/chess-club"
    assert "s3cret" not in response.text


@pytest.mark.asyncio
async def test_a_hidden_page_gets_the_generic_card(
    guest: Viewer, owner: Viewer, make_page
) -> None:
    await make_page(
        owner=owner,
        slug="chess-club",
        name="Royal Chess Society",
        visibility=PageVisibility.private,
    )

    hidden = await guest.client.get("/api/og/p/chess-club", headers=MY)
    missing = await guest.client.get("/api/og/p/no-such-club", headers=MY)

    assert hidden.status_code == missing.status_code == 200
    assert "Royal Chess Society" not in hidden.text
    assert meta(hidden.text, "og:title") == "Chess Club"
    assert meta(missing.text, "og:title") == "No Such Club"


@pytest.mark.asyncio
async def test_a_profile_card_respects_visible_to(
    guest: Viewer, member: Viewer, owner: Viewer
) -> None:
    await owner.client.patch(
        "/api/me/profile",
        json={
            "handle": "aigerb",
            "visibility": "internal",
            "publication_version": "profile-v1",
            "bio": "Builds campus tools",
        },
    )

    guest_resp = await guest.client.get("/api/og/u/aigerb", headers=MY)
    assert guest_resp.status_code == 200
    assert "Builds campus tools" not in guest_resp.text
    assert meta(guest_resp.text, "og:title") == "Aigerb"

    member_resp = await member.client.get("/api/og/u/aigerb", headers=MY)
    assert member_resp.status_code == 200
    assert meta(member_resp.text, "og:title") == "Owner Test"
    assert meta(member_resp.text, "og:description") == "Builds campus tools"
    assert meta(member_resp.text, "og:url") == "https://my.nuspace.kz/u/aigerb"


@pytest.mark.asyncio
async def test_a_template_card_serves_active_and_hides_inactive(
    db, guest: Viewer
) -> None:
    async with db.begin() as session:
        session.add_all(
            [
                PageTemplate(
                    slug="student-club",
                    name="Student Club",
                    description="Club starter layout",
                    page_content={},
                    thumbnail="https://nuspace.kz/assets/club.png",
                    is_active=True,
                ),
                PageTemplate(
                    slug="draft-tpl",
                    name="Secret Draft Template",
                    page_content={},
                    is_active=False,
                ),
            ]
        )

    active = await guest.client.get("/api/og/t/student-club", headers=MY)
    assert active.status_code == 200
    assert meta(active.text, "og:title") == "Student Club"
    assert meta(active.text, "og:description") == "Club starter layout"
    assert meta(active.text, "og:url") == "https://my.nuspace.kz/t/student-club"
    assert meta(active.text, "og:image") == "https://nuspace.kz/assets/club.png"

    inactive = await guest.client.get("/api/og/t/draft-tpl", headers=MY)
    assert inactive.status_code == 200
    assert "Secret Draft Template" not in inactive.text
    assert meta(inactive.text, "og:title") == "Draft Tpl"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("path", "host"),
    [
        ("/api/og/p/chess-club/settings", "my.nuspace.kz"),
        ("/api/og/p/chess-club/edit", "my.nuspace.kz"),
        ("/api/og/p/chess-club", "nuspace.kz"),
        ("/api/og/chess-club", "my.nuspace.kz"),
    ],
)
async def test_a_page_card_is_only_at_my_p_slug(
    guest: Viewer, owner: Viewer, make_page, path: str, host: str
) -> None:
    await make_page(owner=owner, slug="chess-club", name="Royal Chess Society")

    response = await guest.client.get(path, headers={"host": host})

    assert response.status_code == 200
    assert "Royal Chess Society" not in response.text


@pytest.mark.asyncio
async def test_a_path_that_is_only_called_pages_is_a_generic_card(guest: Viewer) -> None:
    response = await guest.client.get("/api/og/pages", headers=MY)

    assert response.status_code == 200
    assert meta(response.text, "og:title") == "Pages"
