from __future__ import annotations

import asyncio
from typing import Annotated

from backend.modules.auth.dependencies import get_creds_or_401, set_request_access_actor
from backend.modules.auth.models import UserRole
from backend.modules.courses.degree_audit.jobs import DegreeAuditJobService
from backend.modules.courses.degree_audit.service import DegreeAuditService
from backend.modules.courses.degree_audit.tasks import (
    CloudTasksDegreeAuditEnqueuer,
    DegreeAuditTaskEnqueuer,
)
from fastapi import Depends, HTTPException, Request, status
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import id_token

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


async def get_degree_audit_task_enqueuer(request: Request) -> DegreeAuditTaskEnqueuer:
    config = request.app.state.config
    worker_url = config.DEGREE_AUDIT_WORKER_URL
    if not worker_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="degree_audit_worker_not_configured",
        )
    invoker = (
        config.DEGREE_AUDIT_TASK_SERVICE_ACCOUNT
        or f"nuspace-degree-audit-invoker@{config.GCP_PROJECT_ID}.iam.gserviceaccount.com"
    )
    return CloudTasksDegreeAuditEnqueuer(
        project=config.GCP_PROJECT_ID,
        location=config.DEGREE_AUDIT_TASKS_LOCATION,
        queue=config.DEGREE_AUDIT_TASKS_QUEUE,
        worker_url=worker_url,
        service_account_email=invoker,
        dispatch_deadline_seconds=config.DEGREE_AUDIT_DISPATCH_DEADLINE_SECONDS,
    )


async def get_degree_audit_job_service(
    request: Request,
    degree_audit_service: Annotated[
        DegreeAuditService, Depends(get_degree_audit_service)
    ],
    task_enqueuer: Annotated[DegreeAuditTaskEnqueuer, Depends(get_degree_audit_task_enqueuer)],
) -> DegreeAuditJobService:
    config = request.app.state.config
    bucket_name = (
        config.DEGREE_AUDIT_BUCKET_NAME or f"{config.GCP_PROJECT_ID}-degree-audit-tmp"
    )
    return DegreeAuditJobService(
        degree_audit_service=degree_audit_service,
        task_enqueuer=task_enqueuer,
        storage_client=request.app.state.storage_client,
        bucket_name=bucket_name,
        job_stale_seconds=config.DEGREE_AUDIT_JOB_STALE_SECONDS,
    )


async def verify_degree_audit_worker_token(request: Request) -> dict:
    """Verify the OIDC token on callbacks from the Cloud Run worker."""
    auth_header = request.headers.get("authorization")
    if not auth_header or not auth_header.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="missing_bearer_token"
        )
    token = auth_header.split(" ", 1)[1].strip()
    config = request.app.state.config
    expected_email = (
        config.DEGREE_AUDIT_WORKER_SERVICE_ACCOUNT
        or f"nuspace-degree-audit-worker@{config.GCP_PROJECT_ID}.iam.gserviceaccount.com"
    )
    audience = config.DEGREE_AUDIT_CALLBACK_AUDIENCE or config.PUBLIC_WEBHOOK_URL
    try:
        claims = await asyncio.to_thread(
            id_token.verify_oauth2_token,
            token,
            GoogleAuthRequest(),
            audience,
        )
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_token")
    if claims.get("iss") not in {"accounts.google.com", "https://accounts.google.com"}:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_token_issuer"
        )
    if claims.get("email") != expected_email or claims.get("email_verified") is False:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_token_email")
    set_request_access_actor(request, actor="degree-audit-worker")
    return claims
