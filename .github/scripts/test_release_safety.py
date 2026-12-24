"""Regression checks for the release publication and database guards."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
WAIT = ROOT / ".github/scripts/wait-for-release-tests.sh"
GUARD = ROOT / "ansible/roles/backend/files/check-db-revisions.sh"
SHA = "a" * 40

FAKE_GH = """#!/usr/bin/env bash
set -eu
[[ "$*" == *"head_sha=$GITHUB_SHA"* && "$*" == *"branch=main"* && "$*" == *"event=push"* ]]
if [[ "${GH_FAIL:-}" == 1 ]]; then exit 1; fi
printf '%s\\n' "$GH_RESPONSE"
"""

FAKE_DOCKER = """#!/usr/bin/env bash
set -eu
case "$1" in
  ps)
    if [[ "${DOCKER_FAIL:-}" == 1 ]]; then exit 1; fi
    printf '%s\\n' "${CONTAINERS-postgres}"
    ;;
  volume) printf '%s\\n' "${VOLUMES:-}" ;;
  exec)
    [[ "$2" == postgres && "$*" == *"ON_ERROR_STOP=1"* ]]
    sql="${@: -1}"
    case "$sql" in
      *"SELECT to_regclass"*)
        if [[ "${DB_FAIL:-}" == presence ]]; then exit 1; fi
        printf '%s\\n' "${DB_HAS_VERSION-t}"
        ;;
      *"COALESCE(NULLIF(version_num"*)
        if [[ "${DB_FAIL:-}" == revisions ]]; then exit 1; fi
        printf '%s\\n' "${DB_REVISIONS-abc}"
        ;;
      *"WITH user_objects"*)
        if [[ "${DB_FAIL:-}" == empty ]]; then exit 1; fi
        printf '%s\\n' "${DB_EMPTY-f}"
        ;;
      *) exit 99 ;;
    esac
    ;;
  *) exit 99 ;;
esac
"""


class MockGuardTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.env = dict(os.environ, PATH=self.tmp.name + ":" + os.environ["PATH"])
        self.env.pop("NUSPACE_GUARD_POSTGRES_CONTAINER", None)
        for name, source in (("gh", FAKE_GH), ("docker", FAKE_DOCKER)):
            path = Path(self.tmp.name) / name
            path.write_text(source)
            path.chmod(0o755)

    def invoke(self, path, args=(), **env):
        return subprocess.run(
            ["bash", str(path), *args],
            env={**self.env, **env},
            capture_output=True, text=True, timeout=5,
        )

    def gate(self, runs, **env):
        return self.invoke(
            WAIT, GITHUB_REPOSITORY="ulanpy/nuspace", GITHUB_SHA=SHA,
            RELEASE_TEST_WAIT_SECONDS="0", GH_RESPONSE=json.dumps({"workflow_runs": runs}),
            **env,
        )

    @staticmethod
    def run_record(conclusion="success", **changes):
        return {
            "id": 1, "head_sha": SHA, "head_branch": "main", "event": "push",
            "status": "completed", "conclusion": conclusion, **changes,
        }

    def test_only_successful_exact_main_sha_publishes(self):
        self.assertEqual(self.gate([self.run_record()]).returncode, 0)
        for runs in (
            [],
            [self.run_record("failure")],
            [self.run_record("cancelled")],
            [self.run_record(head_sha="b" * 40)],
            [self.run_record(event="pull_request")],
            [self.run_record(head_branch="feature")],
            [self.run_record(status="in_progress", conclusion=None)],
            [self.run_record(), self.run_record("cancelled", id=2)],
        ):
            with self.subTest(runs=runs):
                self.assertNotEqual(self.gate(runs).returncode, 0)
        self.assertNotEqual(self.gate([self.run_record()], GH_FAIL="1").returncode, 0)

    def test_compatible_and_incompatible_revisions(self):
        self.assertEqual(self.invoke(GUARD, ("abc,def",), DB_REVISIONS="abc\ndef").returncode, 0)
        for value in ("future", "abc\nfuture", "__INVALID_REVISION__"):
            self.assertNotEqual(self.invoke(GUARD, ("abc,def",), DB_REVISIONS=value).returncode, 0)
        self.assertNotEqual(self.invoke(GUARD, ("",)).returncode, 0)

    def test_db_errors_and_unversioned_nonempty_db_block(self):
        for env in (
            {"DB_FAIL": "presence"},
            {"DB_FAIL": "revisions"},
            {"DB_HAS_VERSION": "f", "DB_FAIL": "empty"},
            {"DB_HAS_VERSION": "f", "DB_EMPTY": "f"},
            {"DB_REVISIONS": "", "DB_EMPTY": "f"},
            {"DB_HAS_VERSION": "unexpected"},
            {"DOCKER_FAIL": "1"},
        ):
            with self.subTest(env=env):
                self.assertNotEqual(self.invoke(GUARD, ("abc",), **env).returncode, 0)
        for env in ({"DB_HAS_VERSION": "f"}, {"DB_REVISIONS": ""}):
            self.assertEqual(self.invoke(GUARD, ("abc",), DB_EMPTY="t", **env).returncode, 0)

    def test_bootstrap_only_when_allowed_and_no_expected_data_volume(self):
        self.assertNotEqual(self.invoke(GUARD, ("abc",), CONTAINERS="").returncode, 0)
        self.assertEqual(self.invoke(GUARD, ("abc", "allow-bootstrap"), CONTAINERS="").returncode, 0)
        self.assertNotEqual(
            self.invoke(GUARD, ("abc", "allow-bootstrap"), CONTAINERS="", VOLUMES="infra_postgres-data").returncode, 0
        )


@unittest.skipUnless(os.environ.get("NUSPACE_GUARD_TEST_CONTAINER"), "requires isolated CI PostgreSQL")
class IsolatedPostgresTest(unittest.TestCase):
    def test_guard_against_actual_postgres(self):
        container = os.environ["NUSPACE_GUARD_TEST_CONTAINER"]
        # Never run the following DDL against a normal dev or production DB.
        self.assertTrue(container.startswith("nuspace-test-"))
        cmd = ["docker", "exec", container, "psql", "-X", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "nuspace_test", "-Atc"]

        def sql(statement):
            return subprocess.check_output([*cmd, statement], text=True).strip()

        def check(allowed, expected):
            r = subprocess.run(
                ["bash", str(GUARD), allowed],
                env={**os.environ, "NUSPACE_GUARD_POSTGRES_CONTAINER": container},
                text=True, capture_output=True, timeout=15,
            )
            self.assertEqual(r.returncode == 0, expected, r.stdout + r.stderr)

        self.assertEqual(sql("SELECT count(*) FROM pg_tables WHERE schemaname='public'"), "0")
        try:
            check("abc,def", True)
            sql("CREATE TABLE guard_test (id integer)")
            check("abc,def", False)
            sql("CREATE TABLE alembic_version (version_num varchar(32) PRIMARY KEY)")
            check("abc,def", False)
            sql("INSERT INTO alembic_version VALUES ('abc'), ('def')")
            check("abc,def", True)
            check("abc", False)
        finally:
            sql("DROP TABLE IF EXISTS alembic_version; DROP TABLE IF EXISTS guard_test")
        check("abc,def", True)


if __name__ == "__main__":
    unittest.main()
