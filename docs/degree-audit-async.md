# Async degree audit (Cloud Tasks → Cloud Run worker)

The API no longer parses transcript PDFs on the request path. It fetches the
registrar PDF, snapshots degree requirements, uploads a private GCS bundle and
enqueues a Cloud Task. A separate Cloud Run service computes the audit and
reports completion to the API over an OIDC-authenticated callback.

## Components

- **API (VM, existing FastAPI)**: owns Postgres, `degree_audit_jobs`, GCS
  input/output, Cloud Tasks enqueue, and the completion callback. It never
  receives the worker's database credentials.
- **Cloud Run service `degree-audit-worker`**: reads the input bundle, parses
  the PDF with the existing pure `audit_core`, writes `result.json`, calls the
  API back, and deletes the temporary artifacts. It has no database access.
- **Cloud Tasks queue `degree-audit`**: 10 in-flight requests max, 2 dispatches
  per second, 4 total attempts (initial + 3 retries), 10s→300s backoff.
  `dispatch_deadline` is set per task to 300s by the API.
- **GCS bucket `<project>-degree-audit-tmp`**: private, uniform access, 1-day
  lifecycle; a separate bucket from media.

## Build/deploy order (manual Terraform apply)

1. Build/publish the backend image containing
   `backend.modules.courses.degree_audit.worker`.
2. Apply the Terraform change for the target environment (the exact
   `-backend-config` / var-file workflow is the usual one for this repo). This
   creates the two service accounts, the private bucket, the Cloud Tasks queue,
   the Cloud Run service, and the IAM bindings. The queue API is enabled too.
3. Apply the DB migration to that environment (`alembic upgrade head`), which
   adds `degree_audit_jobs`.
4. Put the Terraform outputs into the API `.env` before restarting FastAPI:
   - `DEGREE_AUDIT_WORKER_URL` = `terraform output -raw degree_audit_worker_url`
   - `DEGREE_AUDIT_CALLBACK_AUDIENCE` = the public API base URL
     (`https://nuspace.kz` in production, `https://stage.nuspace.kz` in staging)
   Optional values (defaults match the Terraform names):
   - `DEGREE_AUDIT_BUCKET_NAME`
   - `DEGREE_AUDIT_TASKS_QUEUE` (default `degree-audit`)
   - `DEGREE_AUDIT_TASKS_LOCATION` (default `europe-central2`)
   - `DEGREE_AUDIT_TASK_SERVICE_ACCOUNT`
   - `DEGREE_AUDIT_WORKER_SERVICE_ACCOUNT`
   The worker already gets its bucket and callback URL from Terraform.
5. Deploy the backend image through the normal CI/Ansible path. The deploy
   workflow updates the worker service image after the service exists.
6. Existing synchronous `/degree-audit/audit/registrar` and `/audit/pdf`
   endpoints remain available as a fallback.

## Smoke test

1. Run an audit from the UI; it should return a queued job and then poll
   `GET /api/degree-audit/jobs/{job_id}`.
2. Check the Cloud Run service logs for
   `degree_audit_worker job_id=... duration_ms=...`.
3. Confirm `degree_audit_jobs.status = succeeded` and a row in
   `degree_audit_results` exists.
4. Confirm no `input.json` / `transcript.pdf` / `result.json` remains under
   `degree-audit/jobs/<job_id>/` after completion (best-effort delete; lifecycle
   is the safety net).
5. Close the tab while a job is running; the callback should still persist the
   result, and a later page load should show it via `/degree-audit/result`.

## Failure behavior

- Permanent input errors (invalid PDF, malformed bundle) are written as a
  failed result, reported to the API, and acknowledged with 2xx so Cloud Tasks
  does not retry them.
- Transient worker failures return 5xx and are retried by Cloud Tasks.
- A job stuck in `queued`/`running` longer than
  `DEGREE_AUDIT_JOB_STALE_SECONDS` is marked `failed` with `job_timeout` when
  read.
