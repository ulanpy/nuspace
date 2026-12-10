# Course Info import

## Seed a local development environment

Start the local Compose stack using the root [Quick Start](../../../../README.md#quick-start).
With the stack running, execute these commands from `infra/`.

```sh
docker compose exec -T -w /nuros/backend fastapi .venv/bin/alembic upgrade head

for csv in grades.csv SP2025.csv FA2025.csv SP2026.csv; do
  docker compose exec -T -w /nuros fastapi \
    backend/.venv/bin/python -m backend.modules.courses.csv_parsers.grade_reports "$csv" || exit 1
done

gzip -dc ../backend/modules/courses/course_info/course-info-full.json.gz |
  docker compose exec -T -w /nuros fastapi \
    backend/.venv/bin/python -m backend.modules.courses.course_info.import_catalog \
    apply /dev/stdin --include-grade-only
```

The snapshot contains 2,175 verified CurrIQunet syllabi collected on December 8,
2026. The active catalogue listed 2,177 courses. The DPE 641 report returned
HTTP 500, and the PETE 411 report had empty description fields. Replaying the
commands reuses existing grade reports and course identities.

On an empty database, the four CSV files produce 3,985 distinct grade reports
from 4,217 rows. The seeded Course Info index contains 2,257 courses, including
courses with historical statistics only.

Set `COURSE_INFO_SEARCH_ENABLED=true` in `infra/.env` and run
`docker compose restart fastapi` from `infra/`. Search for **MATH 161** on
[localhost](http://localhost) and open the course result, or go directly to
[Course Info](http://courses.localhost/stats?course=MATH%20161). The example
shows a syllabus and historical statistics. The snapshot import rebuilds the
Course Info search index.

## Refresh the curriculum snapshot

Collect a pilot batch from the repository root.

```sh
python -m backend.modules.courses.course_info.import_catalog collect /tmp/course-info.json \
  "MATH 161" "MATH 162" "CSCI 151"
```

Omitting the codes enumerates the available CurrIQunet catalogue. Review skipped
reports and save the JSON as a versioned input to staging and production. The
snapshot contains no local database IDs. A record's optional `aliases` list
represents verified equivalences, not every code observed next to it in a
cross-list; conflicting claims fail the import.

Subsequent snapshots can use `--previous /path/to/verified.json` to reuse reports
whose current link, title, and source timestamp match. Collect without it to
refresh every report.

After the database migration and the grade CSV coverage check, apply the
snapshot in the target FastAPI environment.

```sh
python -m backend.modules.courses.course_info.import_catalog apply /tmp/course-info.json \
  --include-grade-only
```

The flag creates entries for existing, unambiguous grade-only courses. Omit it
to restrict creation to the snapshot. The command links against the target
database and rebuilds the new search index. Subsequent grade CSV imports match
known course codes and create grade-only entries for new codes. Reapplying an
identical grade CSV reuses its reports.

With Gemini configured, both imports also write search embeddings to PostgreSQL
and reuse vectors whose search text is unchanged. To backfill existing Course
Info vectors, rerun `apply` with the saved snapshot. To backfill grade report
vectors, replay the corresponding CSV imports. Local development without a
Gemini key can still import and use text search.

## Pilot syllabus section search

After applying the snapshot, run from `infra/` on the local stack.

```sh
docker compose exec -T -w /nuros/backend fastapi .venv/bin/alembic upgrade head
docker compose exec -T -w /nuros fastapi backend/.venv/bin/python \
  -m backend.modules.courses.course_info.import_catalog index-sections \
  "MATH 251" "ELCE 205" "MATH 161"
```

Use `--text-only` if the Gemini quota is unavailable. The command reads saved
syllabi from PostgreSQL. It can be rerun to populate missing vectors or can
be run without course codes to add sections for the entire imported catalog.
Subsequent `apply` runs refresh sections for courses already selected for
section search. Courses continue to appear once in the main results.

`verified_joint_sections.csv` records joint sections checked against official
Registrar archives. Each row requires the complete set of codes, semester,
section, and instructor to match. Add evidence from the corresponding archive
for new joint sections. Unverified combinations stay unlinked. A verified
shared report appears on each course page with the same report ID and a
Joint section label. The evidence contains no environment-specific IDs.

Enable `COURSE_INFO_SEARCH_ENABLED=true` after verifying catalogue coverage in
the target environment. The switch replaces the three separate course sources
in global search and AI Overview. Course Info deep links are available after
the snapshot import. The original Statistics list remains available at
`/stats` and the semester-specific My Courses data keeps its existing tables.
