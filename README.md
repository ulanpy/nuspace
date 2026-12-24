<div align="center">
  <a href="https://nuspace.kz"><img src="web/src/assets/nuspace_logo.svg" alt="Nuspace logo" width="96"></a>

  # Nuspace

  **An open-source web platform for Nazarbayev University students.**

  Build your semester schedule, explore courses and grade statistics, track degree requirements, and discover campus resources.

  [Open Nuspace](https://nuspace.kz) · [Local development](#local-development) · [Contribute](CONTRIBUTING.md)

  [![Production](https://img.shields.io/endpoint?url=https%3A%2F%2Fnuspace.kz%2Fapi%2Fversions%2Fbadge&label=production)](https://nuspace.kz/api/versions/release)
  [![Staging](https://img.shields.io/endpoint?url=https%3A%2F%2Fstage.nuspace.kz%2Fapi%2Fversions%2Fbadge&label=staging)](https://stage.nuspace.kz/api/versions/release)
</div>

## Local development

Requires Git and Docker with Compose v2.

```bash
git clone https://github.com/ulanpy/nuspace.git
cd nuspace/infra
cp .env.example .env
```

Edit `.env` in `infra/` before starting. Use a development Telegram bot token (from
[@BotFather](https://t.me/botfather)) and development-only application secrets.
With `MOCK_KEYCLOAK=True` and `USE_GCS_EMULATOR=True`, Keycloak and GCP values
marked as `secret` can remain placeholders. Set `GEMINI_API_KEY` for optional local
Gemini features and Grafana credentials if you enable monitoring.

```bash
docker compose up --build
```

Open [localhost](http://localhost). Staging and production receive configuration
from GCP Secret Manager, not the local template. Set `IS_DEBUG=False`,
`MOCK_KEYCLOAK=False`, and `USE_GCS_EMULATOR=False` in those environments. See the
[release workflow](docs/ci-cd-release.md) for deployment.

<details>
<summary>Search indexes and Course Info data</summary>

On fresh volumes, rebuild the Meilisearch indexes from Postgres once. Repeat after
bulk changes made outside the app. Run from `infra/` in a separate shell:

```bash
docker compose exec fastapi /nuros/backend/.venv/bin/python \
  -m backend.bootstrap.rebuild_search
```

To populate Course Info with syllabi and historical grade reports, follow the
[local Course Info setup](backend/modules/courses/course_info/README.md#seed-a-local-development-environment).

With Gemini configured, fill missing vectors from existing Pages, Events, Course
Info, and prepared syllabus sections after migrations and imports:

```bash
docker compose exec fastapi /nuros/backend/.venv/bin/python \
  -m backend.bootstrap.backfill_search_embeddings
```

The command preserves existing vectors and can be rerun after an interruption.

</details>

<details>
<summary>Local monitoring</summary>

Local trace and profile export is off by default. To enable it, set
`OBSERVABILITY_ENABLED=true` in `infra/.env` and run from `infra/`:

```bash
docker compose --profile monitoring up -d
```

</details>

## Tech stack

- **Backend:** Python 3.12, FastAPI, PostgreSQL (pgvector), Redis, RabbitMQ, Meilisearch
- **Frontend:** TypeScript, React 19, Vite+, Tailwind CSS
- **Infrastructure:** Docker Compose, Google Cloud, Cloudflare, Terraform, Ansible, GitHub Actions

## Documentation

- [Backend architecture](docs/adr/0003-backend-module-architecture.md) · [Frontend architecture](docs/adr/0005-frontend-architecture.md) · [Frontend conventions](docs/adr/0004-frontend-conventions.md)
- [Release workflow](docs/ci-cd-release.md) · [Terraform infrastructure](docs/adr/0009-terraform-infrastructure.md)
- [Monitoring](docs/adr/0006-monitoring-stack.md) · [Database backups](docs/adr/0007-database-backup-strategy.md) · [WireGuard VPN](docs/adr/0008-wireguard-vpn.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow and testing.
Browse [open issues](https://github.com/ulanpy/nuspace/issues) or join the
[developer chat](https://t.me/nuspacedevcommunity).

<details>
<summary>Agent skills</summary>

This repo uses [Matt Pocock's AI engineering skills](https://github.com/mattpocock/skills). They live in `.agents/skills/` and are not tracked in git.

To install them, follow the [official installation instructions](https://github.com/mattpocock/skills#installation-30-second-setup) (via [skills.sh](https://skills.sh/mattpocock/skills) or your agent's plugin system).

</details>

## License

[MIT](LICENSE) · [Contact the maintainer](mailto:ulan.sharipov@alumni.nu.edu.kz)
