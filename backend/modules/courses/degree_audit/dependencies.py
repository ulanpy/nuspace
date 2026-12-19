from __future__ import annotations

from typing import Annotated

from backend.modules.auth.dependencies import get_creds_or_401
from backend.modules.auth.models import UserRole
from backend.modules.courses.degree_audit.service import DegreeAuditService
from fastapi import Depends, HTTPException, status

_degree_audit_service: DegreeAuditService | None = None


async def get_degree_audit_service() -> DegreeAuditService:
    global _degree_audit_service
    if _degree_audit_service is None:
        _degree_audit_service = DegreeAuditService()
    return _degree_audit_service


async def require_admin(
    creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
) -> tuple[dict, dict]:
    """Return the caller's principals, raising 403 unless they are an admin."""
    role = creds[1].get("role")
    if role != UserRole.admin.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="admin_required",
        )
    return creds
