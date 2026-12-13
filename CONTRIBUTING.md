# Contributing to Nuspace

Welcome! Please be respectful and constructive when working with others.

[Issues](https://github.com/ulanpy/nuspace/issues) ·
[Developer chat](https://t.me/nuspacedevcommunity) ·
[Local setup](README.md#2-configure-environment-variables)

## Getting started

- **Small fixes and documentation** — Open a pull request directly.
- **Bug reports** — Include reproduction steps and expected behavior.
- **New features, major refactors, or older issues** — Join our
  [developer chat](https://t.me/nuspacedevcommunity) to discuss ideas, context,
  and potential constraints.

Browse the [open issues](https://github.com/ulanpy/nuspace/issues) to find
something to work on.

## Development workflow

> [!IMPORTANT]
> Create feature branches from `dev` and target `dev` in your pull requests.
> `main` is reserved for production.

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

Once your fork is cloned, follow the [local setup instructions](README.md#2-configure-environment-variables)
starting from environment configuration in `infra/`.

### Feature branches

```bash
git fetch upstream
git switch -c feat/short-description upstream/dev
# Make your changes and run relevant checks.
git add <files>
git commit -m "feat: describe the change"
git push -u origin feat/short-description
```

Open a pull request from your fork into `ulanpy/nuspace:dev`.

### Keeping your branch updated

Your PR must be up to date with `dev` before it can merge:

```bash
git fetch upstream
git switch feat/short-description
git rebase upstream/dev
```

<details>
<summary>Resolving rebase conflicts</summary>

Resolve the conflicts, stage the resolved files with `git add`, and run
`git rebase --continue`. Repeat as needed. To return to the state before the
rebase, run `git rebase --abort`.

</details>

If you've already pushed your branch, use `--force-with-lease` after rebasing to
avoid accidentally overwriting someone else's changes:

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

Run the checks relevant to your changes. PRs into `dev` require both CI jobs:

| Area | Required CI checks | Additional local checks |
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

### Merge requirements

- Your branch is up to date with `dev`. If `dev` moves, update your branch
  and wait for checks to run again.
- Both `backend` and `frontend` checks pass.
- At least one approving review, including approval of the most recent
  reviewable push by someone other than its author.
- All review conversations are resolved.

Address feedback, resolve conflicts, and push updates to the same branch. New
commits may require another approval.

## Getting help

Open an issue or join the [developer chat](https://t.me/nuspacedevcommunity).
You can also email [ulan.sharipov@alumni.nu.edu.kz](mailto:ulan.sharipov@alumni.nu.edu.kz).
