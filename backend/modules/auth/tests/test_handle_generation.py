"""Tests for auto-generated handles and default internal Profile visibility."""

import pytest
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from backend.modules.auth.models import User, UserRole, UserScope
from backend.modules.auth.repository import UserRepository
from backend.modules.auth.schemas import UserSchema
from backend.modules.pages.models import PageVisibility
from backend.modules.shared.handle import (
    ACCOUNT_RESERVED_WORDS,
    base_handle_from_email,
    validate_handle,
)
from backend.tests.harness import Viewer


@pytest.mark.parametrize(
    ("email", "expected"),
    [
        ("aiger.bergenov@nu.edu.kz", "aiger-bergenov"),
        ("ab@nu.edu.kz", "ab-nu"),
        ("admin@nu.edu.kz", "admin-nu"),
        ("pages@nu.edu.kz", "pages-nu"),
        ("p@nu.edu.kz", "p-nu"),
        ("u@nu.edu.kz", "u-nu"),
        ("t@nu.edu.kz", "t-nu"),
        ("create@nu.edu.kz", "create-nu"),
        ("people@nu.edu.kz", "people-nu"),
        ("discover@nu.edu.kz", "discover-nu"),
        ("...___...@nu.edu.kz", "user"),
        ("Aigerim_B.2026@nu.edu.kz", "aigerim-b-2026"),
        ("x" * 60 + "@nu.edu.kz", "x" * 50),
    ],
)
def test_base_handle_from_email(email: str, expected: str) -> None:
    handle = base_handle_from_email(email)
    assert handle == expected
    assert validate_handle(handle) == handle


def test_validate_handle_rejects_reserved_words() -> None:
    for word in ("discover", "create", "people", "pages", "p", "t", "u", "settings"):
        assert word in ACCOUNT_RESERVED_WORDS
        with pytest.raises(ValueError):
            validate_handle(word)


@pytest.mark.asyncio
async def test_new_user_gets_unique_handle_and_internal_visibility(
    db: async_sessionmaker[AsyncSession],
) -> None:
    async with db.begin() as session:
        repo = UserRepository(session)
        first = await repo.upsert(
            UserSchema(
                email="aiger.b@nu.edu.kz",
                role=UserRole.default,
                scope=UserScope.allowed,
                name="Aiger",
                surname="B",
                picture="",
                sub="sub-1",
            )
        )
        second = await repo.upsert(
            UserSchema(
                email="aiger+b@nu.edu.kz",
                role=UserRole.default,
                scope=UserScope.allowed,
                name="Aiger",
                surname="Two",
                picture="",
                sub="sub-2",
            )
        )
        assert first.handle == "aiger-b"
        assert first.profile_visibility == PageVisibility.internal
        assert first.links == []
        assert second.handle == "aiger-b-2"
        assert second.profile_visibility == PageVisibility.internal


@pytest.mark.asyncio
async def test_db_check_constraint_rejects_reserved_and_invalid_handles(
    db: async_sessionmaker[AsyncSession],
) -> None:
    async with db.begin() as session:
        accepted = (
            await session.execute(
                text(
                    "SELECT h FROM unnest(CAST(:handles AS text[])) AS h "
                    "WHERE validate_handle(h)"
                ),
                {"handles": sorted(ACCOUNT_RESERVED_WORDS)},
            )
        ).scalars()
        assert list(accepted) == []
        assert (await session.execute(text("SELECT validate_handle('aigerb')"))).scalar()

    with pytest.raises(IntegrityError):
        async with db.begin() as session:
            session.add(
                User(
                    sub="bad-handle-sub",
                    email="bad@nu.edu.kz",
                    role=UserRole.default,
                    scope=UserScope.allowed,
                    name="Bad",
                    surname="Handle",
                    handle="discover",
                )
            )


@pytest.mark.asyncio
async def test_me_endpoint_includes_handle_for_new_mock_user(
    app: FastAPI, guest: Viewer, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend.modules.auth.tests.test_session_across_hosts_http import FakeRedis

    monkeypatch.setattr(app.state, "redis", FakeRedis())
    login = await guest.client.get("https://my.nuspace.kz/api/login")
    assert login.status_code == 303
    callback = await guest.client.get(login.headers["location"])
    assert callback.status_code == 303

    me = await guest.client.get("https://my.nuspace.kz/api/me")
    assert me.status_code == 200
    assert me.json()["user"]["handle"] == "bob"
