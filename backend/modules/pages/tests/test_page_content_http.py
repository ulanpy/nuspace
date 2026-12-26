"""What a save does with `page_content`, over HTTP.

Content is validated after the permission checks and before any write; the
cleaned document is what is stored. Search text is derived on the server
(`test_page_content_search_http.py` covers finding it through search).
"""

import pytest
from backend.modules.pages.models import PageVisibility
from backend.tests.harness import Viewer

HEADING_ID = "Heading-3f1c9a2e-7b1d-4e5a-9c2e-0a1b2c3d4e5f"
RICH_ID = "RichText-3f1c9a2e-7b1d-4e5a-9c2e-0a1b2c3d4e50"
BUTTON_ID = "Button-3f1c9a2e-7b1d-4e5a-9c2e-0a1b2c3d4e51"

BAD_CONTENT = {"content": [{"type": "NoSuchBlock", "props": {"id": "x"}}, "not a block"]}


def _doc(*blocks: dict) -> dict:
    return {"root": {"props": {}}, "content": list(blocks), "zones": {}}


def _heading(text: str) -> dict:
    return {"type": "Heading", "props": {"id": HEADING_ID, "text": text}}


async def _read(viewer: Viewer, slug: str = "chess-club") -> dict:
    response = await viewer.client.get(f"/api/pages/{slug}")
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.asyncio
async def test_invalid_content_on_update_is_a_422_that_lists_the_errors(
    owner: Viewer, make_page
) -> None:
    await make_page(owner=owner, slug="chess-club", name="Chess Club")

    response = await owner.client.patch(
        "/api/pages/chess-club", json={"name": "Renamed Club", "page_content": BAD_CONTENT}
    )

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "page_content_invalid"
    assert detail["message"]
    assert {error["path"] for error in detail["errors"]} == {"$.content[0].type", "$.content[1]"}
    assert all(error["message"] for error in detail["errors"])
    after = await _read(owner)
    assert after["name"] == "Chess Club"
    assert after["page_content"] == {}
    assert after["revision"] == 1


@pytest.mark.asyncio
async def test_invalid_content_on_create_is_a_422_and_creates_nothing(
    member: Viewer, guest: Viewer
) -> None:
    response = await member.client.post(
        "/api/pages",
        json={"name": "Chess Club", "slug": "chess-club", "page_content": BAD_CONTENT},
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "page_content_invalid"
    assert (await guest.client.get("/api/pages/chess-club")).status_code == 404


@pytest.mark.asyncio
async def test_a_stranger_is_refused_before_the_content_is_looked_at(
    member: Viewer, owner: Viewer, make_page
) -> None:
    await make_page(owner=owner, slug="chess-club")

    response = await member.client.patch(
        "/api/pages/chess-club", json={"page_content": BAD_CONTENT}
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_a_hidden_page_is_not_found_before_the_content_is_looked_at(
    member: Viewer, owner: Viewer, make_page
) -> None:
    await make_page(owner=owner, slug="chess-club", visibility=PageVisibility.private)

    response = await member.client.patch(
        "/api/pages/chess-club", json={"page_content": BAD_CONTENT}
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_the_cleaned_document_is_what_is_stored(owner: Viewer, make_page) -> None:
    await make_page(owner=owner, slug="chess-club")
    dirty = _doc(
        {
            "type": "RichText",
            "props": {
                "id": RICH_ID,
                "richtext": '<p onclick="x()">hi</p><script>alert(1)</script>',
            },
        }
    )

    saved = await owner.client.patch("/api/pages/chess-club", json={"page_content": dirty})

    assert saved.status_code == 200, saved.text
    expected = "<p>hi</p>"
    assert saved.json()["page_content"]["content"][0]["props"]["richtext"] == expected
    stored = await _read(owner)
    assert stored["page_content"]["content"][0]["props"]["richtext"] == expected


@pytest.mark.asyncio
async def test_a_page_holding_an_unsafe_link_can_still_be_saved(owner: Viewer, make_page) -> None:
    await make_page(owner=owner, slug="chess-club")
    content = _doc(
        {
            "type": "Button",
            "props": {"id": BUTTON_ID, "label": "Go", "href": "javascript:alert(1)"},
        }
    )

    saved = await owner.client.patch("/api/pages/chess-club", json={"page_content": content})

    assert saved.status_code == 200, saved.text
    assert saved.json()["page_content"]["content"][0]["props"]["href"] == ""


@pytest.mark.asyncio
async def test_a_valid_document_round_trips_unchanged(owner: Viewer, make_page) -> None:
    await make_page(owner=owner, slug="chess-club")
    content = _doc(_heading("Welcome"))

    saved = await owner.client.patch("/api/pages/chess-club", json={"page_content": content})

    assert saved.status_code == 200, saved.text
    assert (await _read(owner))["page_content"] == content


@pytest.mark.asyncio
async def test_a_page_can_still_be_created_without_content(member: Viewer) -> None:
    response = await member.client.post(
        "/api/pages", json={"name": "Chess Club", "slug": "chess-club"}
    )

    assert response.status_code == 200, response.text
    assert response.json()["page_content"] == {}
