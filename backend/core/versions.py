"""Public runtime release metadata; no dependency on databases or user sessions."""

import json
import os
import re
from pathlib import Path

from fastapi import APIRouter, Response
from fastapi.responses import JSONResponse, RedirectResponse

FRONTEND_ROOT = Path("/var/www/my-app/out")
RELEASE_MARKER = "release-version.json"
RELEASE_URL = "https://github.com/ulanpy/nuspace/releases/tag/release-"
NO_CACHE = {"Cache-Control": "no-store"}


def _sha(value: object) -> str | None:
    if isinstance(value, str) and re.fullmatch(r"[0-9a-f]{40}", value):
        return value
    return None


def _frontend_metadata(root: Path) -> dict[str, object]:
    try:
        data = json.loads((root / RELEASE_MARKER).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def inspect_versions(environment: str, frontend_root: Path) -> dict[str, str | None]:
    """Report a release only if the running backend matches the installed archive."""
    backend_tree = _sha(os.environ.get("NUSPACE_BACKEND_TREE"))
    frontend = _frontend_metadata(frontend_root)
    frontend_release = _sha(frontend.get("release"))
    frontend_tree = _sha(frontend.get("frontend_tree"))
    expected_backend_tree = _sha(frontend.get("backend_tree"))
    status = "unknown"
    release = None
    try:
        frontend_exists = (frontend_root / "_hosts/root/index.html").is_file()
    except OSError:
        frontend_exists = False
    if not frontend_exists:
        status = "frontend_unavailable"
    elif backend_tree and expected_backend_tree and frontend_release and frontend_tree:
        if backend_tree == expected_backend_tree:
            status = "matched"
            release = frontend_release
        else:
            status = "mixed"
    return {
        "environment": environment,
        "status": status,
        "release": release,
        "backend_tree": backend_tree,
        "frontend_tree": frontend_tree,
        "frontend_release": frontend_release,
        "frontend_expected_backend_tree": expected_backend_tree,
        "release_url": RELEASE_URL + release if release else None,
    }


def create_versions_router(environment: str, frontend_root: Path = FRONTEND_ROOT) -> APIRouter:
    # Operational endpoints are public and deliberately excluded from the app's
    # generated API client. They report code provenance, not general service health.
    router = APIRouter(include_in_schema=False)

    @router.get("/versions")
    def versions() -> Response:
        return JSONResponse(inspect_versions(environment, frontend_root), headers=NO_CACHE)

    @router.get("/versions/badge")
    def versions_badge() -> Response:
        report = inspect_versions(environment, frontend_root)
        status = report["status"]
        if status == "matched" and report["release"]:
            message, color = report["release"][:7], "0969da"
        elif status == "mixed":
            message, color = "mixed", "orange"
        elif status == "frontend_unavailable":
            message, color = "frontend unavailable", "red"
        else:
            message, color = "unknown", "lightgrey"
        return JSONResponse(
            {
                "schemaVersion": 1,
                "label": environment,
                "message": message,
                "color": color,
                "cacheSeconds": 300,
            },
            headers=NO_CACHE,
        )

    @router.get("/versions/release")
    def versions_release() -> Response:
        report = inspect_versions(environment, frontend_root)
        if url := report["release_url"]:
            return RedirectResponse(url, headers=NO_CACHE)
        return JSONResponse(report, headers=NO_CACHE)

    return router
