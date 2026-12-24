# Release workflow

`main` is the only long-lived branch. A push to `main` triggers a build and a
Test run in parallel. An immutable release is published only after both succeed
for the same commit SHA; deployments are manual and never build images.

## Build

`.github/workflows/build.yml` runs on every push to `main` (and can be
dispatched manually). It:

- builds the FastAPI image when its `backend/` tree is new, using the
  branchless tag `kamikadze24/fastapi:backend-<tree>`;
- builds `postgres-walg` and the backup sidecar by their infra tree;
- builds the frontend once and packages it as `frontend.tar.gz`, including a
  release-version marker with the source commit SHA and component tree IDs;
- records all Docker image digests, the frontend content key, and the Alembic
  revision graph in `manifest.json`;
- waits for the `Test` workflow triggered by the same push to `main` to succeed,
  then publishes the manifest and frontend archive on GitHub release
  `release-<commit-sha>`.

If Test fails, is cancelled, or does not finish within the wait timeout, the
build does not publish a release. Rerun the exact SHA's Test and then Build
release (where the Actions run is available). Previously published releases are
not changed retroactively.

The release is keyed by the full commit SHA. If that release already exists,
the build is a no-op. Never overwrite a published release; a rebuild is a new
commit (and therefore a new release).

## Deploy

Both environments are manual:

```bash
gh workflow run "Deploy staging" --ref main -f release=<full-commit-sha>
gh workflow run "Deploy production" --ref main -f release=<full-commit-sha>
```

`Deploy staging` and `Deploy production` are thin wrappers over
`.github/workflows/deploy.yml`. The deploy workflow:

- verifies that the input is a full commit SHA present in `main` history;
- downloads the release manifest and frontend archive from the GitHub release;
- copies the FastAPI digest into the target environment's Artifact Registry
  when it is not already there;
- passes the downloaded frontend archive to Ansible, which unpacks it on the VM;
- updates the Cloud Run jobs/worker by digest and runs Ansible on the VM using
  the manifest's pinned `postgres-walg` and backup image digests.

Environment selection is an explicit workflow input, never inferred from the
branch name. Production should additionally be protected by a GitHub
Environment with manual approval.

The Actions run title includes the selected full release SHA and environment.
The workflow still executes from `main`, but registers a Deployment with the
selected release SHA via the GitHub Deployments API after SHA/ancestry validation.
An invalid SHA is rejected before recording a deployment; later failures appear
in the deployment history.
After a successful rollout, previous successful deployments in that environment
are marked inactive. Failed rollouts leave the last successful record active.
The record describes the last reported rollout, not continuous runtime health.
The GitHub Environment remains configured for secrets and approvals; custom
GitHub App deployment protection rules are incompatible with `deployment: false`.
The explicit deployment record does not impose additional commit-status gates.

## Runtime versions

The public endpoints at [production](https://nuspace.kz/api/versions) and
[staging](https://stage.nuspace.kz/api/versions) report the release only when the
backend image's baked-in source tree matches the backend tree recorded in the
installed frontend archive. The frontend artifact identity includes the release
SHA, so identical frontend source trees still receive a new release marker. The
backend can reuse the same image without restarting solely to change its version.

The frontend role clears the old marker before replacing static files and
publishes the new marker only after the files and nginx reload succeed. During
an update, an unmatched pair is reported as `mixed`; missing or invalid metadata
is `unknown`, and a missing root frontend is `frontend_unavailable`.

README badges use Shields.io to fetch `/api/versions/badge` and link to
`/api/versions/release`, which redirects to the matched GitHub release. If an
environment cannot be reached, Shields renders an error badge rather than a
claimed version. Shields caches endpoint badges for at least five minutes, and
GitHub may cache them further; this is not an instantaneous health check. Releases predating this feature cannot report a
version through these endpoints until a supporting release is deployed.

## Rollback

Redeploy an older release:

```bash
gh workflow run "Deploy production" --ref main -f release=<older-commit-sha>
```

No images are rebuilt and Git history is not rewritten. The manifest records
the same artifacts that were used when that release was first deployed.

The backend role refuses a deployment when the database's current Alembic
revision is not part of the target release's migration revisions. The current
deployment workflow runs the same check before changing runtime services, even
for older releases. A database query error or missing Alembic revision on a
nonempty database blocks the rollout. A genuinely empty database may run initial
migrations; on a fresh host only a release carrying the strict guard can defer
that check until PostgreSQL has started. This blocks rolling the application
back past an applied migration; down migrations must be handled explicitly.

## Known limits

- Upstream third-party images (`redis`, `rabbitmq`, `nginx`, etc.) are still
  referenced by tag in `infra/prod.docker-compose.yml`; pin them by digest if
  bit-for-bit environment parity is required.
- Release assets and old images are not garbage-collected yet. Keep at least
  the rollback window before adding retention.
