import json
import os
import re
from functools import cached_property
from urllib.parse import urlsplit

import requests
from backend.common.service_origin import (
    Environment,
    Service,
    app_hosts,
    cookie_domain,
    environment_from,
    service_origin,
)
from dotenv import load_dotenv
from pydantic_settings import BaseSettings

ENV_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../../"))
load_dotenv(os.path.join(ENV_DIR, ".env"), override=False)


class Config(BaseSettings):
    """
    without type hints: required in all: dev/staging/prod
    """

    SESSION_MIDDLEWARE_KEY: str
    DB_NAME: str
    DB_USER: str
    DB_PASSWORD: str
    DB_HOST: str
    DB_PORT: int
    REDIS_HOST: str
    REDIS_PORT: int
    BUCKET_NAME: str
    # Pre-parsed registrar schedule catalog written by Cloud Run Job
    SCHEDULE_SYNC_GCS_OBJECT: str = "registrar/course_schedule_catalog.json"
    MEILISEARCH_MASTER_KEY: str
    MEILISEARCH_URL: str
    TELEGRAM_CHANNEL_SEARCH_ENABLED: bool = False
    CELERY_BROKER_URL: str
    IS_DEBUG: bool
    TELEGRAM_BOT_TOKEN: str
    TG_WEBHOOK_SECRET_TOKEN: str
    # Fallback Telegram chat (Grafana alerts + SG Otinish when ministry chat_id is null).
    TELEGRAM_CHAT_ID: int | None = None
    NUSPACE: str
    DEV_APP_URL: str = "http://localhost"
    GCP_PROJECT_ID: str
    GCP_TOPIC_ID: str
    PUSH_AUTH_SERVICE_ACCOUNT: str
    PUSH_AUTH_AUDIENCE: str
    VM_SERVICE_ACCOUNT_EMAIL: str
    GCP_SIGNING_SERVICE_ACCOUNT_KEY_JSON: str | None = None
    MOCK_KEYCLOAK: bool  # always set True in local dev
    USE_GCS_EMULATOR: bool  # keep True for local dev; For staging/prod .env will have it False
    GCS_EMULATOR_HOST: str
    QUALTRICS_API_TOKEN: str | None = None
    QUALTRICS_DATA_CENTER_ID: str | None = None
    QUALTRICS_SURVEY_ID: str | None = None
    # Gemini (Telegram /post event extraction).
    # Local dev: GEMINI_API_KEY + GEMINI_USE_ENTERPRISE=false (default when IS_DEBUG).
    # Prod VM: GEMINI_USE_ENTERPRISE=true — ADC via attached service account, no API key.
    GEMINI_API_KEY: str | None = None
    GEMINI_MODEL: str = "gemini-3-flash-preview"
    GEMINI_LOCATION: str = "global"
    # Embeddings need a regional endpoint; Gemini 3 Flash uses global.
    GEMINI_EMBEDDING_LOCATION: str = "europe-central2"
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-001"
    GEMINI_USE_ENTERPRISE: bool | None = None
    # Async degree audit (Cloud Tasks → Cloud Run worker → GCS handoff).
    # Bucket defaults to "<project>-degree-audit-tmp" when empty; the worker URL
    # is a Terraform output and must be supplied by the deployment environment.
    DEGREE_AUDIT_BUCKET_NAME: str = ""
    DEGREE_AUDIT_TASKS_QUEUE: str = "degree-audit"
    DEGREE_AUDIT_TASKS_LOCATION: str = "europe-central2"
    DEGREE_AUDIT_WORKER_URL: str = ""
    DEGREE_AUDIT_TASK_SERVICE_ACCOUNT: str = ""
    DEGREE_AUDIT_WORKER_SERVICE_ACCOUNT: str = ""
    DEGREE_AUDIT_CALLBACK_AUDIENCE: str = ""
    DEGREE_AUDIT_DISPATCH_DEADLINE_SECONDS: int = 300
    DEGREE_AUDIT_JOB_STALE_SECONDS: int = 3600
    # Header mapping for easy reference when setting values
    GCS_METADATA_HEADERS: dict = {
        "filename": "x-goog-meta-filename",
        "media_table": "x-goog-meta-media-table",
        "entity_id": "x-goog-meta-entity-id",
        "media_format": "x-goog-meta-media-format",
        "media_order": "x-goog-meta-media-order",
        "mime_type": "x-goog-meta-mime-type",
        "content_type": "Content-Type",
    }
    APP_JWT_SECRET_256: str
    _COOKIE_ACCESS_NAME: str = "access_token"
    _COOKIE_REFRESH_NAME: str = "refresh_token"
    _COOKIE_APP_NAME: str = "app_token"
    APP_TOKEN_EXPIRY_MINUTES: int = 5
    OBSERVABILITY_ENABLED: bool = True
    # OpenTelemetry (OTLP → Alloy → Tempo). Empty endpoint disables trace export.
    OTEL_SERVICE_NAME: str = "fastapi"
    OTEL_EXPORTER_OTLP_ENDPOINT: str = "http://alloy:4317"
    # Per-process head-sampling budgets. At low traffic every request is traced;
    # at high traffic the buckets protect the application from tracing overhead.
    OTEL_TRACE_NORMAL_MAX_PER_SECOND: float = 10.0
    OTEL_TRACE_CRITICAL_MAX_PER_SECOND: float = 10.0

    class Config:
        env_file = os.path.join(ENV_DIR, "infra/.env")
        env_file_encoding = "utf-8"
        extra = "allow"

    def _cookie_name(self, base: str) -> str:
        # Production and staging share the .nuspace.kz parent domain (so one
        # sign-in works across all service hosts), but must not share cookie
        # slots. Namespace staging's cookies so a production session cannot be
        # sent to staging (and vice versa) with the wrong signing/realm.
        name = base if not self.IS_DEBUG else base.removeprefix("_")
        return f"{name}_staging" if self.ENVIRONMENT == "staging" else name

    @cached_property
    def COOKIE_ACCESS_NAME(self) -> str:
        return self._cookie_name(self._COOKIE_ACCESS_NAME)

    @cached_property
    def COOKIE_REFRESH_NAME(self) -> str:
        return self._cookie_name(self._COOKIE_REFRESH_NAME)

    @cached_property
    def COOKIE_APP_NAME(self) -> str:
        return self._cookie_name(self._COOKIE_APP_NAME)

    @cached_property
    def SIGNING_SERVICE_ACCOUNT_INFO(self) -> dict | None:
        if not self.GCP_SIGNING_SERVICE_ACCOUNT_KEY_JSON:
            return None
        return json.loads(self.GCP_SIGNING_SERVICE_ACCOUNT_KEY_JSON)

    @cached_property
    def HOME_URL(self) -> str:
        """Default browser app origin when no request context (dev: localhost)."""
        if not self.IS_DEBUG:
            return self.NUSPACE.rstrip("/")
        return self.DEV_APP_URL.rstrip("/")

    @cached_property
    def ENVIRONMENT(self) -> Environment:
        return environment_from(is_debug=self.IS_DEBUG, nuspace_url=self.NUSPACE)

    def service_origin(self, service: Service) -> str:
        """Origin of a service host here (dev: `*.localhost` on DEV_APP_URL's port)."""
        dev_port = urlsplit(self.DEV_APP_URL).port if self.ENVIRONMENT == "dev" else None
        return service_origin(service, self.ENVIRONMENT, dev_port)

    @cached_property
    def APP_HOSTS(self) -> frozenset[str]:
        """Hostnames a browser reaches the app on here: the six service hosts.

        Dev also accepts DEV_APP_URL's host and the cloudflared tunnel's host.
        """
        if self.ENVIRONMENT == "dev":
            return app_hosts(self.ENVIRONMENT, self.HOME_URL, self.PUBLIC_WEBHOOK_URL)
        return app_hosts(self.ENVIRONMENT, self.HOME_URL)

    @cached_property
    def COOKIE_DOMAIN(self) -> str | None:
        """`Domain` of the auth cookies: `.nuspace.kz`, or host-only (None) in dev."""
        return cookie_domain(self.ENVIRONMENT)

    @cached_property
    def PUBLIC_WEBHOOK_URL(self) -> str:
        """
        Inbound webhooks (Telegram, GCS Pub/Sub push) and shareable external links in dev.
        Uses the cloudflared quick-tunnel URL when available; falls back to HOME_URL.
        """
        if not self.IS_DEBUG:
            return self.NUSPACE.rstrip("/")
        tunnel_url = self.discover_tunnel_url()
        if tunnel_url:
            return tunnel_url.rstrip("/")
        return self.HOME_URL

    @cached_property
    def DATABASE_URL(self) -> str:
        return f"postgresql+asyncpg://{self.DB_USER}:{self.DB_PASSWORD}@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"

    @cached_property
    def REDIS_URL(self):
        return f"redis://{self.REDIS_HOST}:{self.REDIS_PORT}"

    @cached_property
    def gemini_use_enterprise(self) -> bool:
        """GCP enterprise backend on prod; Developer API + key locally."""
        if self.GEMINI_USE_ENTERPRISE is not None:
            return self.GEMINI_USE_ENTERPRISE
        return not self.IS_DEBUG

    @cached_property
    def ROUTING_PREFIX(self) -> str:
        """
        Used to differentiate between different backend services.
        For example, if we have two backend services:
        - nuspace.kz (main service)
        - tunnel1.nuspace.kz (tunnel service)
        Then the routing prefix for the first service is nuspace.kz and for the second
        service is tunnel1.nuspace.kz.
        Use cases:
        - Used to generate blob filename for the media upload.
        - Used to validate if the GCS event belongs to the current backend service.
        """
        raw_url = self.PUBLIC_WEBHOOK_URL
        if "://" in raw_url:
            return raw_url.split("://", 1)[1]
        raise ValueError(f"Invalid URL: {raw_url}")

    def discover_tunnel_url(self) -> str | None:
        """
        Resolve the public dev URL from cloudflared metrics (http://cloudflared:2000/metrics).
        """
        try:
            resp = requests.get("http://cloudflared:2000/metrics", timeout=10)
            if resp.status_code == 200:
                match = re.search(r'userHostname="(https://[^"\\]+)"', resp.text)
                if match:
                    return match.group(1)
        except Exception as e:
            print(f"Failed to discover tunnel URL: {e}", flush=True)
        return None

    @property
    def DISCOVERED_TUNNEL_URL(self) -> str | None:
        """Backward-compatible alias for tunnel discovery."""
        return self.discover_tunnel_url()


config = Config()
