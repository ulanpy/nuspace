"""Cloud Tasks enqueue adapter for asynchronous degree-audit jobs."""

from __future__ import annotations

import json
from datetime import timedelta
from typing import Protocol

from google.api_core.exceptions import AlreadyExists
from google.cloud import tasks_v2


class DegreeAuditTaskEnqueuer(Protocol):
    async def enqueue(self, job_id: str) -> None: ...


class CloudTasksDegreeAuditEnqueuer:
    def __init__(
        self,
        *,
        project: str,
        location: str,
        queue: str,
        worker_url: str,
        service_account_email: str,
        audience: str | None = None,
        dispatch_deadline_seconds: int = 300,
    ) -> None:
        if not worker_url:
            raise ValueError("DEGREE_AUDIT_WORKER_URL is required")
        if not service_account_email:
            raise ValueError("DEGREE_AUDIT_TASK_SERVICE_ACCOUNT is required")
        self.project = project
        self.location = location
        self.queue = queue
        self.worker_url = worker_url.rstrip("/")
        self.service_account_email = service_account_email
        self.audience = (audience or self.worker_url).rstrip("/")
        self.dispatch_deadline_seconds = dispatch_deadline_seconds

    async def enqueue(self, job_id: str) -> None:
        async with tasks_v2.CloudTasksAsyncClient() as client:
            parent = client.queue_path(self.project, self.location, self.queue)
            task = tasks_v2.Task(
                name=f"{parent}/tasks/degree-audit-{job_id}",
                http_request=tasks_v2.HttpRequest(
                    url=f"{self.worker_url}/",
                    http_method=tasks_v2.HttpMethod.POST,
                    headers={"Content-Type": "application/json"},
                    body=json.dumps({"job_id": job_id}).encode("utf-8"),
                    oidc_token=tasks_v2.OidcToken(
                        service_account_email=self.service_account_email,
                        audience=self.audience,
                    ),
                ),
                dispatch_deadline=timedelta(seconds=self.dispatch_deadline_seconds),
            )
            try:
                await client.create_task(parent=parent, task=task)
            except AlreadyExists:
                # The canonical task name makes duplicate enqueue a no-op.
                return
