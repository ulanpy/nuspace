import pytest
from backend.common.dependencies import get_uow
from backend.core.configs.config import config
from backend.modules.auth.dependencies import get_creds_or_401
from backend.modules.courses.degree_audit.api import router
from backend.modules.courses.degree_audit.dependencies import get_degree_audit_service
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient


@pytest.mark.asyncio
@pytest.mark.parametrize("submitted_username", ["", "someone.else"])
async def test_registrar_audit_uses_authenticated_users_email(submitted_username, monkeypatch):
    monkeypatch.setattr(config, "IS_DEBUG", False)
    received = {}

    class AuditService:
        async def audit_with_registrar(self, **kwargs):
            received.update(kwargs)
            return {"year": kwargs["year"]}

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_creds_or_401] = lambda: (
        {"email": "student.name@nu.edu.kz"},
        {"sub": "student-id"},
    )
    app.dependency_overrides[get_uow] = lambda: object()
    app.dependency_overrides[get_degree_audit_service] = lambda: AuditService()

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post(
            "/degree-audit/audit/registrar",
            json={
                "year": "2025",
                "majors": ["Computer Science"],
                "username": submitted_username,
                "password": "test-password",
            },
        )

    assert response.status_code == 200
    assert received["username"] == "student.name"
    assert received["student_sub"] == "student-id"
    assert received["password"] == "test-password"
