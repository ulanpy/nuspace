#!/usr/bin/env bash
# Inspect the target PostgreSQL database without changing its schema.
set -euo pipefail

allowed="${1:-}"
mode="${2:-existing-only}"
container="${NUSPACE_GUARD_POSTGRES_CONTAINER:-postgres}"
if [[ ! "$allowed" =~ ^[a-zA-Z0-9_-]+(,[a-zA-Z0-9_-]+)*$ ]]; then
  echo "Missing or invalid target release migration revisions" >&2
  exit 1
fi
if [[ "$mode" != existing-only && "$mode" != allow-bootstrap ]]; then
  echo "Invalid migration guard mode" >&2
  exit 1
fi

# A new release can initialize a fresh VM, but its backend role MUST run
# this guard again after creating PostgreSQL. Legacy rollback releases cannot
# be bootstrapped without a successful current-schema check.
if ! command -v docker >/dev/null; then
  if [[ "$mode" == allow-bootstrap ]]; then
    echo "Docker not installed yet; database guard will run after bootstrap"
    exit 0
  fi
  echo "Cannot verify database: Docker is unavailable" >&2
  exit 1
fi
containers=$(docker ps -a --filter "name=^/$container$" --format '{{.Names}}')
if [[ -z "$containers" ]]; then
  if [[ "$mode" == allow-bootstrap ]]; then
    volumes=$(docker volume ls --format '{{.Name}}')
    if ! grep -Eq '(^|_)postgres-data$' <<< "$volumes"; then
      echo "No PostgreSQL container or expected data volume; checking database after bootstrap"
      exit 0
    fi
  fi
  echo "Cannot verify existing database: postgres container is missing" >&2
  exit 1
fi

query() {
  docker exec "$container" sh -c \
    'exec psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$1"' sh "$1"
}

# Do not hide connection, permissions or SQL errors. A failed query aborts.
has_version=$(query "SELECT to_regclass('alembic_version') IS NOT NULL")
case "$has_version" in
  t)
    revisions=$(query "SELECT COALESCE(NULLIF(version_num, ''), '__INVALID_REVISION__') FROM alembic_version ORDER BY version_num")
    ;;
  f) revisions="" ;;
  *) echo "Cannot determine presence of alembic_version" >&2; exit 1 ;;
esac

if [[ -n "$revisions" ]]; then
  while IFS= read -r revision; do
    if [[ ! "$revision" =~ ^[a-zA-Z0-9_-]+$ || ",$allowed," != *",$revision,"* ]]; then
      echo "Database migration revision '$revision' is not in the target release's migration history" >&2
      exit 1
    fi
  done <<< "$revisions"
  echo "Database migration revision(s) are compatible with target release"
  exit 0
fi

# No recorded Alembic revision is safe only for an actually empty application
# database. Ignore system relations, the empty Alembic table and objects owned
# by PostgreSQL extensions (e.g. pgvector).
empty=$(query "$(cat <<'SQL'
WITH user_objects AS (
  SELECT 'pg_class'::regclass AS classid, c.oid AS objid
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'
    AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
    AND c.oid IS DISTINCT FROM to_regclass('alembic_version')
  UNION ALL
  SELECT 'pg_type'::regclass, t.oid
  FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
  WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'
    AND t.typtype IN ('d', 'e', 'r', 'm')
  UNION ALL
  SELECT 'pg_proc'::regclass, p.oid
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'
)
SELECT NOT EXISTS (
  SELECT 1 FROM user_objects o
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_depend d
    WHERE d.classid = o.classid AND d.objid = o.objid
      AND d.refclassid = 'pg_extension'::regclass AND d.deptype = 'e'
  )
)
SQL
)")
if [[ "$empty" != t ]]; then
  echo "Database contains application objects but has no Alembic revision; refusing deployment" >&2
  exit 1
fi
echo "Verified empty database; initial migrations are allowed"
