"""What `PageService` does with `page_content` on create and update.

The repository is mocked, so these pin the service's side of the contract:
content is validated after the permission checks and before any write, the
cleaned document is what gets stored, and `content_text` is derived from it on
the server whatever the client sent. That the stored row and the search index
really end up that way is the HTTP tests' job (`test_page_content_http.py`).
"""

from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from backend.modules.pages.constants import PAGE_CONTENT_INVALID_CODE
from backend.modules.pages.models.page import PageVisibility
from backend.modules.pages.repository import PageRepository
from backend.modules.pages.schemas import PageCreateRequest, PageUpdateRequest
from backend.modules.pages.service import PageService
from fastapi import HTTPException

OWNER = ({"sub": "owner"}, {"role": "default"})
STRANGER = ({"sub": "stranger"}, {"role": "default"})

HEADING_ID = "Heading-3f1c9a2e-7b1d-4e5a-9c2e-0a1b2c3d4e5f"
RICH_ID = "RichText-3f1c9a2e-7b1d-4e5a-9c2e-0a1b2c3d4e50"
BUTTON_ID = "Button-3f1c9a2e-7b1d-4e5a-9c2e-0a1b2c3d4e51"


def _async_return(value):
    async def _call(*_args, **_kwargs):
        return value

    return _call


def _page_stub(**overrides):
    values = {
        "id": 7,
        "name": "Test",
        "description": None,
        "visibility": PageVisibility.public,
        "owner": "owner",
        "slug": "club",
        "page_content": {},
        "vote_score": 0,
        "revision": 1,
        "created_at": datetime(2026, 1, 1, tzinfo=timezone.utc),
        "updated_at": datetime(2026, 1, 1, tzinfo=timezone.utc),
        "owner_user": None,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _service(*, visibility=PageVisibility.public):
    stored = _page_stub(visibility=visibility)

    repo = MagicMock(spec=PageRepository)
    repo.get_by_slug = _async_return(stored)
    repo.is_admin = AsyncMock(return_value=False)
    repo.get_user_by_sub = AsyncMock(return_value=object())
    repo.count_owned_pages = AsyncMock(return_value=0)
    repo.add_page = AsyncMock(return_value=stored)
    repo.update_page = AsyncMock(return_value=stored)
    repo.get_revision = AsyncMock(return_value=1)
    repo.upsert_search = AsyncMock(return_value=None)
    repo.get_by_id = _async_return(stored)
    repo.load_relations = _async_return(None)
    repo.list_media = _async_return([])
    repo.get_viewer_votes = _async_return({})
    repo.get_viewer_saved_ids = _async_return(set())

    uow = MagicMock()
    uow.get_repo = MagicMock(return_value=repo)
    uow.__aenter__ = _async_return(None)
    uow.__aexit__ = _async_return(False)

    async def map_to_resources(*_args, **_kwargs):
        return [[]]

    resolver = MagicMock(map_to_resources=map_to_resources)
    return PageService(uow=uow, media_attachment_resolver=resolver), repo


def _heading(text: str) -> dict:
    return {"type": "Heading", "props": {"id": HEADING_ID, "text": text}}


def _doc(*blocks) -> dict:
    return {"root": {"props": {}}, "content": list(blocks), "zones": {}}


BAD_DOC = {"content": [{"type": "NoSuchBlock", "props": {"id": "x"}}, "not a block"]}


def _create(**fields) -> PageCreateRequest:
    return PageCreateRequest(name="Test Club", slug="test-club", **fields)


# -- create -------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_stores_the_cleaned_document():
    service, repo = _service()
    dirty = _doc(
        {
            "type": "RichText",
            "props": {"id": RICH_ID, "richtext": "<p>hi</p><script>alert(1)</script>"},
        }
    )

    await service.create_page(infra=MagicMock(), page_data=_create(page_content=dirty), user=OWNER)

    stored = repo.add_page.await_args.args[0]
    assert stored.page_content["content"][0]["props"]["richtext"] == "<p>hi</p>"


@pytest.mark.asyncio
async def test_create_derives_content_text_and_ignores_the_clients():
    service, repo = _service()

    await service.create_page(
        infra=MagicMock(),
        page_data=_create(
            page_content=_doc(_heading("Quokkas gather")), content_text="forged search text"
        ),
        user=OWNER,
    )

    assert repo.add_page.await_args.args[0].content_text == "Quokkas gather"


@pytest.mark.asyncio
async def test_create_without_content_stores_empty_text_even_if_the_client_sent_some():
    service, repo = _service()

    await service.create_page(
        infra=MagicMock(), page_data=_create(content_text="forged search text"), user=OWNER
    )

    assert repo.add_page.await_args.args[0].content_text == ""


@pytest.mark.asyncio
async def test_create_with_invalid_content_is_a_422_with_no_write_and_no_index():
    service, repo = _service()

    with pytest.raises(HTTPException) as caught:
        await service.create_page(
            infra=MagicMock(), page_data=_create(page_content=BAD_DOC), user=OWNER
        )

    assert caught.value.status_code == 422
    detail = caught.value.detail
    assert detail["code"] == PAGE_CONTENT_INVALID_CODE
    assert detail["message"]
    assert {e["path"] for e in detail["errors"]} == {"$.content[0].type", "$.content[1]"}
    assert all(set(e) == {"path", "message"} for e in detail["errors"])
    repo.add_page.assert_not_awaited()
    repo.upsert_search.assert_not_awaited()


@pytest.mark.asyncio
async def test_create_for_another_owner_is_still_a_403_before_the_content_is_looked_at():
    service, repo = _service()

    with pytest.raises(HTTPException) as caught:
        await service.create_page(
            infra=MagicMock(),
            page_data=_create(page_content=BAD_DOC, owner="someone-else"),
            user=OWNER,
        )

    assert caught.value.status_code == 403
    repo.add_page.assert_not_awaited()


@pytest.mark.asyncio
async def test_create_indexes_the_stored_page():
    service, repo = _service()

    await service.create_page(
        infra=MagicMock(), page_data=_create(page_content=_doc(_heading("x"))), user=OWNER
    )

    repo.upsert_search.assert_awaited_once()


# -- update -------------------------------------------------------------------


@pytest.mark.asyncio
async def test_update_stores_the_cleaned_document_and_derived_text():
    service, repo = _service()
    dirty = _doc(
        _heading("Quokkas gather"),
        {
            "type": "RichText",
            "props": {"id": RICH_ID, "richtext": "<p>on <b>Fridays</b></p><iframe></iframe>"},
        },
    )

    await service.update_page(
        infra=MagicMock(),
        slug="club",
        new_data=PageUpdateRequest(page_content=dirty, content_text="forged"),
        user=OWNER,
    )

    written = repo.update_page.await_args.kwargs["new_data"]
    assert written.page_content["content"][1]["props"]["richtext"] == "<p>on <b>Fridays</b></p>"
    assert written.content_text == "Quokkas gather on Fridays"
    values = written.model_dump(exclude_unset=True)
    assert values["content_text"] == "Quokkas gather on Fridays"
    assert values["page_content"] == written.page_content
    repo.upsert_search.assert_awaited_once()


@pytest.mark.asyncio
async def test_update_clearing_the_content_clears_the_text():
    service, repo = _service()

    await service.update_page(
        infra=MagicMock(),
        slug="club",
        new_data=PageUpdateRequest(page_content={"content": []}),
        user=OWNER,
    )

    written = repo.update_page.await_args.kwargs["new_data"]
    assert written.model_dump(exclude_unset=True)["content_text"] == ""


@pytest.mark.asyncio
async def test_update_ignores_content_text_sent_without_page_content():
    service, repo = _service()

    await service.update_page(
        infra=MagicMock(),
        slug="club",
        new_data=PageUpdateRequest(name="Renamed", content_text="forged search text"),
        user=OWNER,
    )

    written = repo.update_page.await_args.kwargs["new_data"]
    assert written.model_dump(exclude_unset=True) == {"name": "Renamed"}


@pytest.mark.asyncio
async def test_update_does_not_mutate_the_callers_request():
    service, _ = _service()
    request = PageUpdateRequest(page_content=_doc(_heading("x")), content_text="forged")

    await service.update_page(infra=MagicMock(), slug="club", new_data=request, user=OWNER)

    assert request.content_text == "forged"
    assert request.model_fields_set == {"page_content", "content_text"}


@pytest.mark.asyncio
async def test_update_ignores_a_null_page_content():
    service, repo = _service()

    await service.update_page(
        infra=MagicMock(),
        slug="club",
        new_data=PageUpdateRequest(name="Renamed", page_content=None),
        user=OWNER,
    )

    written = repo.update_page.await_args.kwargs["new_data"]
    assert written.model_dump(exclude_unset=True) == {"name": "Renamed"}


@pytest.mark.asyncio
async def test_update_with_invalid_content_is_a_422_with_no_write_no_index_no_media_deletion():
    service, repo = _service()

    with pytest.raises(HTTPException) as caught:
        await service.update_page(
            infra=MagicMock(),
            slug="club",
            new_data=PageUpdateRequest(page_content=BAD_DOC, media_ids_to_delete=[9]),
            user=OWNER,
        )

    assert caught.value.status_code == 422
    assert caught.value.detail["code"] == PAGE_CONTENT_INVALID_CODE
    assert [e["path"] for e in caught.value.detail["errors"]] == [
        "$.content[0].type",
        "$.content[1]",
    ]
    repo.update_page.assert_not_awaited()
    repo.upsert_search.assert_not_awaited()


@pytest.mark.asyncio
async def test_update_neutralizes_an_unsafe_button_link_instead_of_refusing_the_save():
    service, repo = _service()
    content = _doc(
        {
            "type": "Button",
            "props": {"id": BUTTON_ID, "label": "Go", "href": "javascript:alert(1)"},
        }
    )

    await service.update_page(
        infra=MagicMock(),
        slug="club",
        new_data=PageUpdateRequest(page_content=content),
        user=OWNER,
    )

    written = repo.update_page.await_args.kwargs["new_data"]
    assert written.page_content["content"][0]["props"]["href"] == ""


@pytest.mark.asyncio
async def test_a_stranger_gets_a_403_before_the_content_is_looked_at():
    service, repo = _service()

    with pytest.raises(HTTPException) as caught:
        await service.update_page(
            infra=MagicMock(),
            slug="club",
            new_data=PageUpdateRequest(page_content=BAD_DOC),
            user=STRANGER,
        )

    assert caught.value.status_code == 403
    repo.update_page.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_hidden_page_is_a_404_before_the_content_is_looked_at():
    service, repo = _service(visibility=PageVisibility.private)

    with pytest.raises(HTTPException) as caught:
        await service.update_page(
            infra=MagicMock(),
            slug="club",
            new_data=PageUpdateRequest(page_content=BAD_DOC),
            user=STRANGER,
        )

    assert caught.value.status_code == 404
    repo.update_page.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_missing_page_is_a_404_before_the_content_is_looked_at():
    service, repo = _service()
    repo.get_by_slug = _async_return(None)

    with pytest.raises(HTTPException) as caught:
        await service.update_page(
            infra=MagicMock(),
            slug="club",
            new_data=PageUpdateRequest(page_content=BAD_DOC),
            user=OWNER,
        )

    assert caught.value.status_code == 404


def test_the_deprecated_content_text_field_is_marked_in_the_schemas():
    for model in (PageCreateRequest, PageUpdateRequest):
        field = model.model_fields["content_text"]
        assert field.deprecated
        assert "ignored" in field.description.lower()
