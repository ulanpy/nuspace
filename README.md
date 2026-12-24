<div align="center">
  <img src="./backend/core/configs/coverpage.jpg" alt="Nuspace Logo" width="200" height="auto" style="border-radius: 10px; margin-bottom: 20px;">
  
  # Nuspace
  
  **An open-source web platform for Nazarbayev University students.**

  Build your semester schedule, explore courses and grade statistics, track degree requirements, and discover campus resources.

  [nuspace.kz](https://nuspace.kz)

  [![Test](https://github.com/ulanpy/nuspace/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/ulanpy/nuspace/actions/workflows/test.yml)
</div>

## Tech Stack

### Backend
![Python 3.12](https://img.shields.io/badge/Python_3.12-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-FF6600?style=for-the-badge&logo=rabbitmq&logoColor=white)
![Meilisearch](https://img.shields.io/badge/Meilisearch-000000?style=for-the-badge&logo=meilisearch&logoColor=white)

### Frontend
![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![React 19](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Vite+](https://img.shields.io/badge/Vite%2B-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)

### DevOps & Infrastructure
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-7B42BC?style=for-the-badge&logo=terraform&logoColor=white)
![Google Cloud](https://img.shields.io/badge/Google_Cloud-4285F4?style=for-the-badge&logo=google-cloud&logoColor=white)
![Cloudflare](https://img.shields.io/badge/Cloudflare-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)
![Ansible](https://img.shields.io/badge/Ansible-EE0000?style=for-the-badge&logo=ansible&logoColor=white)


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

### Search and Course Info

Meilisearch keeps its indexes on a volume, and the app does not rebuild them when it starts. On a fresh volume they are empty; fill them from Postgres once (and again after a bulk change made outside the app):

```bash
docker compose exec fastapi /nuros/backend/.venv/bin/python -m backend.bootstrap.rebuild_search
```

To populate Course Info with syllabi and historical grade reports, follow the
[local Course Info setup](backend/modules/courses/course_info/README.md#seed-a-local-development-environment).

With Gemini configured, fill missing vectors from existing Pages, Events, Course
Info, and prepared syllabus sections after migrations and imports:

```bash
docker compose exec fastapi /nuros/backend/.venv/bin/python -m backend.bootstrap.backfill_search_embeddings
```

The command preserves existing vectors and can be rerun after an interruption.

### Monitoring

Local trace and profile export is off by default. To enable it, set
`OBSERVABILITY_ENABLED=true` in `infra/.env` and run from `infra/`:

```bash
docker compose --profile monitoring up -d
```

## Documentation

- [Release workflow](docs/ci-cd-release.md) - immutable releases, manual deployments, and rollback
- [ADR-0003: Backend Module Architecture](docs/adr/0003-backend-module-architecture.md) - backend module layering, DI, and cross-module boundaries
- [ADR-0004: Frontend Conventions](docs/adr/0004-frontend-conventions.md) - frontend file organization, naming, and page layout
- [ADR-0005: Frontend Architecture](docs/adr/0005-frontend-architecture.md) - frontend stack, API generation, and media upload flow
- [ADR-0006: Monitoring Stack](docs/adr/0006-monitoring-stack.md) - observability stack (Grafana, Prometheus, Loki, Alloy)
- [ADR-0007: Database Backup Strategy](docs/adr/0007-database-backup-strategy.md) - WAL-G + pg_dump off-site backups
- [ADR-0008: WireGuard VPN](docs/adr/0008-wireguard-vpn.md) - VPN access for internal services
- [ADR-0009: Terraform Infrastructure](docs/adr/0009-terraform-infrastructure.md) - GCP infrastructure, remote state, and IAM

## Agent Skills

This repo uses [Matt Pocock's AI engineering skills](https://github.com/mattpocock/skills). They live in `.agents/skills/` and are not tracked in git.

To install them, follow the [official installation instructions](https://github.com/mattpocock/skills#installation-30-second-setup) (via [skills.sh](https://skills.sh/mattpocock/skills) or your agent's plugin system).

## Contributing

We welcome contributions! Please read the [CONTRIBUTING.md](CONTRIBUTING.md) file for detailed guidelines.

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.

## Contact

For questions or support, reach out to:

- **Email:** [ulan.sharipov@alumni.nu.edu.kz](mailto:ulan.sharipov@alumni.nu.edu.kz)
- **Nuspace dev chat:** https://t.me/nuspacedevcommunity
