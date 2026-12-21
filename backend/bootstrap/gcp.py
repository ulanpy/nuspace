import json
import os

from fastapi import FastAPI
from google.auth.credentials import with_scopes_if_required
from google.cloud import storage
from google.oauth2 import service_account

from backend.core.configs.config import Config


def setup_gcp(app: FastAPI) -> None:
    """Create the GCS client and cache credentials for signed URLs.

    Bucket CORS and the Pub/Sub push subscription are Terraform-managed; the app
    must not mutate shared GCP resources during startup. In production the push
    subscription calls ``/api/bucket/gcs-hook``; in dev a tunnel can be wired
    there explicitly when needed.
    """
    config: Config = app.state.config

    if config.USE_GCS_EMULATOR:
        # Configure client for emulator
        os.environ["STORAGE_EMULATOR_HOST"] = config.GCS_EMULATOR_HOST
        # Use a non-anonymous client with a dummy project for bucket creation support
        app.state.storage_client = storage.Client(project="dev")
        print(
            f"✅ Using GCS emulator at {config.GCS_EMULATOR_HOST} for bucket {config.BUCKET_NAME}"
        )

        # Ensure bucket exists in emulator
        try:
            bucket = app.state.storage_client.get_bucket(config.BUCKET_NAME)
        except Exception:
            try:
                bucket = app.state.storage_client.create_bucket(config.BUCKET_NAME, location="US")
                print(f"✅ Created emulator bucket: {bucket.name}")
            except Exception as e:
                print(
                    f"⚠️  Warning: Could not create emulator bucket "
                    f"'{config.BUCKET_NAME}': {e}"
                )
        # CORS, Pub/Sub and the real bucket are Terraform-managed.
        return

    # Real GCP setup: rely on Application Default Credentials (ADC)
    # When running on GCE, ADC will pull credentials from the metadata server.
    # Ensure container can reach metadata.google.internal (see compose extra_hosts).
    base_credentials = None
    storage_client_project = config.GCP_PROJECT_ID

    def _normalize_service_account_info(info: dict) -> dict:
        normalized = dict(info)
        raw_private_key = normalized.get("private_key")

        if isinstance(raw_private_key, str):
            stripped = raw_private_key.strip()

            if stripped.startswith("{") and stripped.endswith("}"):
                try:
                    nested_info = json.loads(raw_private_key)
                except json.JSONDecodeError:
                    nested_info = None
                if isinstance(nested_info, dict):
                    normalized = {**normalized, **nested_info}
                    normalized["private_key"] = nested_info.get("private_key", raw_private_key)

            normalized_private_key = normalized.get("private_key")

            if isinstance(normalized_private_key, str):
                cleaned_key = normalized_private_key.strip()

                if cleaned_key.startswith('"') and cleaned_key.endswith('"'):
                    cleaned_key = cleaned_key[1:-1]

                if "\\n" in cleaned_key:
                    cleaned_key = cleaned_key.replace("\\n", "\n")

                normalized["private_key"] = cleaned_key

        return normalized

    signing_info: dict | None = None

    if config.SIGNING_SERVICE_ACCOUNT_INFO:
        try:
            signing_info = _normalize_service_account_info(config.SIGNING_SERVICE_ACCOUNT_INFO)
            base_credentials = service_account.Credentials.from_service_account_info(signing_info)
            storage_client_project = signing_info.get("project_id") or config.GCP_PROJECT_ID
        except Exception as exc:
            print(
                "⚠️  Warning: Could not create storage credentials from signing "
                "service account info. Falling back to Application Default "
                f"Credentials. Error: {exc}"
            )
            base_credentials = None
            signing_info = None

    storage_client_credentials = None

    if base_credentials:
        storage_client_credentials = with_scopes_if_required(
            base_credentials,
            storage.Client.SCOPE,
        )

    app.state.storage_client = storage.Client(
        project=storage_client_project,
        credentials=storage_client_credentials,
    )

    # Cache impersonated signing credentials at startup to avoid per-request impersonation
    # These credentials are valid for 1 hour and can be reused across all signing operations
    from backend.modules.google_bucket.utils import load_signing_credentials_from_info

    try:
        if signing_info:
            app.state.signing_credentials = load_signing_credentials_from_info(signing_info)
            print("✅ Cached signing credentials from service account JSON")
        else:
            app.state.signing_credentials = None
            print("⚠️  Warning: Signing service account JSON not provided; signing disabled")
    except Exception as e:
        print(f"⚠️  Warning: Could not cache signing credentials: {e}")
        app.state.signing_credentials = None
