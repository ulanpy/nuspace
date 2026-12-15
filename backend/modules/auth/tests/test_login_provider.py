from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend.modules.auth.service import AuthService


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("hint", "reauth", "expected"),
    [
        (None, False, {}),
        (None, True, {"kc_idp_hint": "google", "prompt": "login", "max_age": 0}),
        ("google-dev", False, {"kc_idp_hint": "google-dev"}),
        ("google-dev", True, {"kc_idp_hint": "google-dev", "prompt": "login", "max_age": 0}),
    ],
)
async def test_login_redirect_uses_selected_provider(hint, reauth, expected):
    authorize = AsyncMock()

    class FakeKeycloak:
        oauth = SimpleNamespace(fakekeycloak=SimpleNamespace(authorize_redirect=authorize))

        @staticmethod
        def redirect_uri(origin):
            return f"{origin}/api/auth/callback"

    service = AuthService(None, FakeKeycloak(), None)
    request = object()
    await service.get_authorize_redirect(request, "state", "https://nuspace.kz", reauth, hint)

    authorize.assert_awaited_once_with(
        request, "https://nuspace.kz/api/auth/callback", state="state", **expected
    )
