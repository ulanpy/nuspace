"""Exercise operational endpoints with a synthetic frontend archive."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.core.versions import create_versions_router, inspect_versions

BACKEND_TREE = "a" * 40
FRONTEND_TREE = "b" * 40
RELEASE = "c" * 40
OTHER = "d" * 40


class VersionsTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "_hosts/root").mkdir(parents=True)
        (self.root / "_hosts/root/index.html").touch()
        self.write_marker()
        env = patch.dict(os.environ, {"NUSPACE_BACKEND_TREE": BACKEND_TREE})
        env.start()
        self.addCleanup(env.stop)

    def write_marker(self, **overrides):
        marker = {
            "release": RELEASE,
            "backend_tree": BACKEND_TREE,
            "frontend_tree": FRONTEND_TREE,
            **overrides,
        }
        (self.root / "release-version.json").write_text(json.dumps(marker), encoding="utf-8")

    def client(self, environment="production"):
        app = FastAPI(root_path="/api")
        app.include_router(create_versions_router(environment, self.root))
        return TestClient(app)

    def test_matches_and_can_reuse_same_backend_tree(self):
        with self.client() as client:
            result = client.get("/api/versions")
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json()["release"], RELEASE)
            self.assertEqual(result.json()["status"], "matched")
            self.assertEqual(result.headers["Cache-Control"], "no-store")
            self.assertEqual(client.get("/api/versions/badge").json()["message"], RELEASE[:7])
            redirect = client.get("/api/versions/release", follow_redirects=False)
            self.assertEqual(
                redirect.headers["Location"],
                "https://github.com/ulanpy/nuspace/releases/tag/release-" + RELEASE,
            )
            self.write_marker(release=OTHER)
            self.assertEqual(client.get("/api/versions").json()["release"], OTHER)

    def test_mismatched_components_never_claim_release(self):
        self.write_marker(backend_tree=OTHER)
        with self.client("staging") as client:
            report = client.get("/api/versions").json()
            self.assertEqual(report["status"], "mixed")
            self.assertIsNone(report["release"])
            self.assertIsNone(report["release_url"])
            badge = client.get("/api/versions/badge").json()
            self.assertEqual((badge["label"], badge["message"]), ("staging", "mixed"))
            self.assertEqual(
                client.get("/api/versions/release", follow_redirects=False).status_code, 200
            )

    def test_invalid_missing_or_legacy_metadata_returns_unknown(self):
        for marker in (None, "not json", "[]", '{"release":"invalid"}'):
            with self.subTest(marker=marker):
                path = self.root / "release-version.json"
                if marker is None:
                    path.unlink(missing_ok=True)
                else:
                    path.write_text(marker, encoding="utf-8")
                self.assertEqual(inspect_versions("production", self.root)["status"], "unknown")
        self.write_marker()
        with patch.dict(os.environ, {"NUSPACE_BACKEND_TREE": ""}):
            self.assertEqual(inspect_versions("production", self.root)["status"], "unknown")

    def test_no_frontend_index_returns_unavailable(self):
        (self.root / "_hosts/root/index.html").unlink()
        with self.client() as client:
            self.assertEqual(client.get("/api/versions").json()["status"], "frontend_unavailable")
            self.assertEqual(client.get("/api/versions/badge").json()["message"], "frontend unavailable")

    def test_operational_routes_do_not_change_generated_api_schema(self):
        with self.client() as client:
            paths = client.get("/api/openapi.json").json()["paths"]
            self.assertNotIn("/versions", paths)
