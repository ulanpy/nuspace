"""Optimistic concurrency on `PageService.update_page`.

The repository is mocked, so these pin what the service does with its answer:
a write the repository refuses (`None`) becomes a 409 carrying the current
revision, and a refused write has no side effects (no index upsert, no media
deletion). That the conditional UPDATE really is atomic is the HTTP tests' job
(`test_page_revision_http.py`).
"""

from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from backend.modules.pages.constants import PAGE_REVISION_CONFLICT_CODE
from backend.modules.pages.models.page import PageVisibility
from backend.modules.pages.repository import PageRepository
from backend.modules.pages.schemas import PageResponse, PageUpdateRequest
from backend.modules.pages.service import PageService
from fastapi import HTTPException
from pydantic import ValidationError

OWNER = ({"sub": "owner"}, {"role": "default"})
STRANGER = ({"sub": "stranger"}, {"role": "default"})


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
        "revision": 3,
        "created_at": datetime(2026, 1, 1, tzinfo=timezone.utc),
        "updated_at": datetime(2026, 1, 1, tzinfo=timezone.utc),
        "owner_user": None,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _service(*, stored_revision=3, visibility=PageVisibility.public, update_result="ok"):
    """`update_result`: "ok" returns the bumped page, "stale" returns None."""
    page = _page_stub(revision=stored_revision, visibility=visibility)
    bumped = _page_stub(revision=stored_revision + 1, name="Renamed", visibility=visibility)

    repo = MagicMock(spec=PageRepository)
    repo.get_by_slug = _async_return(page)
    repo.is_admin = AsyncMock(return_value=False)
    repo.update_page = AsyncMock(return_value=bumped if update_result == "ok" else None)
    repo.get_revision = AsyncMock(return_value=stored_revision)
    repo.upsert_search = AsyncMock(return_value=None)
    repo.get_by_id = _async_return(bumped)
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
    return PageService(uow=uow, media_attachment_resolver=resolver), repo, resolver


@pytest.mark.asyncio
async def test_the_base_revision_is_passed_to_the_conditional_write():
    service, repo, _ = _service()

    response = await service.update_page(
        infra=MagicMock(),
        slug="club",
        new_data=PageUpdateRequest(name="Renamed", base_revision=3),
        user=OWNER,
    )

    assert repo.update_page.await_args.kwargs["base_revision"] == 3
    assert isinstance(response, PageResponse)
    assert response.revision == 4
    repo.upsert_search.assert_awaited_once()


@pytest.mark.asyncio
async def test_no_base_revision_writes_unconditionally():
    service, repo, _ = _service()

    response = await service.update_page(
        infra=MagicMock(),
        slug="club",
        new_data=PageUpdateRequest(name="Renamed"),
        user=OWNER,
    )

    assert repo.update_page.await_args.kwargs["base_revision"] is None
    assert response.revision == 4


@pytest.mark.asyncio
async def test_a_stale_revision_is_a_409_with_the_current_revision():
    service, repo, _ = _service(stored_revision=5, update_result="stale")

    with pytest.raises(HTTPException) as caught:
        await service.update_page(
            infra=MagicMock(),
            slug="club",
            new_data=PageUpdateRequest(name="Renamed", base_revision=3),
            user=OWNER,
        )

    assert caught.value.status_code == 409
    detail = caught.value.detail
    assert detail["code"] == PAGE_REVISION_CONFLICT_CODE
    assert detail["current_revision"] == 5
    assert "changed elsewhere" in detail["message"]


@pytest.mark.asyncio
async def test_a_conflict_has_no_side_effects():
    service, repo, resolver = _service(update_result="stale")

    with pytest.raises(HTTPException):
        await service.update_page(
            infra=MagicMock(),
            slug="club",
            new_data=PageUpdateRequest(name="Renamed", base_revision=1, media_ids_to_delete=[9]),
            user=OWNER,
        )

    repo.upsert_search.assert_not_awaited()
    resolver.delete_many.assert_not_called()
    resolver.get_by_ids.assert_not_called()


@pytest.mark.asyncio
async def test_a_page_deleted_mid_write_is_a_404_not_a_409():
    service, repo, _ = _service(update_result="stale")
    repo.get_revision = AsyncMock(return_value=None)

    with pytest.raises(HTTPException) as caught:
        await service.update_page(
            infra=MagicMock(),
            slug="club",
            new_data=PageUpdateRequest(name="Renamed", base_revision=3),
            user=OWNER,
        )

    assert caught.value.status_code == 404
    repo.upsert_search.assert_not_awaited()


@pytest.mark.asyncio
async def test_permission_is_checked_before_the_revision():
    """A stranger holding a stale revision learns nothing about the page."""
    service, repo, _ = _service(update_result="stale")

    with pytest.raises(HTTPException) as caught:
        await service.update_page(
            infra=MagicMock(),
            slug="club",
            new_data=PageUpdateRequest(name="Renamed", base_revision=1),
            user=STRANGER,
        )

    assert caught.value.status_code == 403
    repo.update_page.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_hidden_page_is_still_a_404_whatever_the_revision():
    service, repo, _ = _service(visibility=PageVisibility.private, update_result="stale")

    with pytest.raises(HTTPException) as caught:
        await service.update_page(
            infra=MagicMock(),
            slug="club",
            new_data=PageUpdateRequest(name="Renamed", base_revision=1),
            user=STRANGER,
        )

    assert caught.value.status_code == 404
    repo.update_page.assert_not_awaited()


def test_base_revision_must_be_positive():
    with pytest.raises(ValidationError):
        PageUpdateRequest(base_revision=0)


def test_base_revision_is_never_a_column_to_write():
    """`base_revision` is a precondition, not a field: the repository strips it."""
    from backend.modules.pages.models.page import Page

    data = PageUpdateRequest(name="Renamed", base_revision=3)
    dumped = data.model_dump(exclude_unset=True, exclude={"media_ids_to_delete", "base_revision"})

    assert dumped == {"name": "Renamed"}
    assert not hasattr(Page, "base_revision")
