# Contributing to Nuspace

Keep contributions focused, constructive, and tested.

[Issues](https://github.com/ulanpy/nuspace/issues) ·
[Developer chat](https://t.me/nuspacedevcommunity) ·
[Local setup](README.md#local-development)

## Getting started

- **Small fixes and documentation** — Open a pull request directly.
- **Bug reports** — Include reproduction steps and expected behavior.
- **New features, major refactors, or older issues** — Join our
  [developer chat](https://t.me/nuspacedevcommunity) to discuss ideas, context,
  and potential constraints.

Browse the [open issues](https://github.com/ulanpy/nuspace/issues) to find
something to work on.

## Development workflow

We use trunk-based development. `main` is the only long-lived integration branch.
Work on short-lived feature branches and open pull requests into `main`.
Keep changes focused and mergeable; merging does not deploy to production.
Maintainers deploy a built release to staging or production by its commit SHA.
See the [release workflow](docs/ci-cd-release.md) for details.

### Fork setup

Fork [the repository](https://github.com/ulanpy/nuspace), then clone your fork
and add the official repository as `upstream`:

```bash
git clone https://github.com/YOUR_USERNAME/nuspace.git
cd nuspace
git remote add upstream https://github.com/ulanpy/nuspace.git
git remote -v
```

Here `origin` is your fork and `upstream` is the official repository.

<details>
<summary>Already cloned the official repository?</summary>

Rename the existing remote and add your fork:

```bash
git remote rename origin upstream
git remote add origin https://github.com/YOUR_USERNAME/nuspace.git
```

</details>

Follow the [local setup instructions](README.md#local-development) from the point
where you configure `.env` in `infra/`.

### Feature branches

```bash
git fetch upstream
git switch -c feat/short-description upstream/main
# Make your changes and run relevant checks.
git add <files>
git commit -m "feat: describe the change"
git push -u origin feat/short-description
```

Open a pull request from your fork into `ulanpy/nuspace:main`.

### Keeping your branch updated

Rebase your feature branch when you need changes from `main` or need to resolve conflicts:

```bash
git fetch upstream
git switch feat/short-description
git rebase upstream/main
```

<details>
<summary>Resolving rebase conflicts</summary>

Resolve the conflicts, stage the resolved files with `git add`, and run
`git rebase --continue`. Repeat as needed. To return to the state before the
rebase, run `git rebase --abort`.

</details>

If you've already pushed your own feature branch, use `--force-with-lease`
after rebasing. Never force-push `main`:

```bash
git push --force-with-lease origin feat/short-description
```

## Development guidelines

- **Scope** — Keep each PR focused. Avoid unrelated refactoring, formatting,
  dependency updates, and drive-by fixes.
- **Code style** — Follow the [backend architecture](docs/adr/0003-backend-module-architecture.md)
  and [frontend conventions](docs/adr/0004-frontend-conventions.md).
- **Commits** — Conventional Commits, such as `fix: correct event date`, are encouraged.
- **AI assistance** — AI-assisted contributions are welcome. You are responsible
  for understanding, reviewing, and testing all submitted code.
- **Security** — Never commit secrets or local `.env` files.

## Testing & validation

Run the checks relevant to your changes. CI runs two jobs for pull requests into `main`:

| Area | CI checks | Additional local checks |
| --- | --- | --- |
| Backend | pytest | Ruff, Black |
| Frontend | Build, TypeScript, host routes, route tree | Tests, lint, formatting |

### Backend

From the repository root:

```bash
docker compose -f infra/test.docker-compose.yml up -d --wait
cd backend
uv sync --frozen
uv run pytest
```

See [backend tests](backend/tests/README.md) for the test services, running
individual tests, and cleanup.

### Frontend

```bash
cd web
pnpm install --frozen-lockfile
pnpm build
git diff --exit-code -- src/routeTree.gen.ts
```

<details>
<summary>Additional local checks</summary>

Run checks relevant to your changes. These are not required CI checks:

```bash
# From backend/
uv run ruff check .
uv run black --check .

# From web/
pnpm test
pnpm lint
pnpm format:check
```

</details>

**API changes** — If a backend API change affects the frontend, run
`pnpm api:generate` from `web/` against a running backend and commit the
updated `web/src/api/schema.d.ts`. Use `pnpm api:check` to check for drift.

Add or update tests when appropriate, and manually verify changed user flows
when automated tests do not cover them.

## Pull requests

Explain **what changed, why, and how you tested it**. Link related issues and
include screenshots for visible UI changes when helpful.

### Before merge

These are the team's review expectations:

- Resolve conflicts with `main` and rerun checks if you update your branch.
- Both `backend` and `frontend` checks pass.
- At least one approving review, including approval of the most recent
  reviewable push by someone other than its author.
- All review conversations are resolved.

Address feedback and push updates to the same branch. New commits may require
another approval. Maintainers merge the pull request; release builds and
deployment are handled separately.

## Getting help

Open an issue or join the [developer chat](https://t.me/nuspacedevcommunity).
You can also email [ulan.sharipov@alumni.nu.edu.kz](mailto:ulan.sharipov@alumni.nu.edu.kz).
