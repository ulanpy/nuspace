"""Keep raw (unexpanded) requirement option tokens so special-pool edits propagate.

The first seed expanded special pools (``SOCELECTIVE`` etc.) into their members
and stored only the expanded result. These columns keep the CSV cell as written
so the service can re-expand against ``degree_audit_special_requirements`` on
every load, making a pool edit take effect.

Revision ID: c7d2e9f4a1b8
Revises: b9f1c7e4a2d8
Create Date: 2026-12-17 14:40:00.000000
"""

import csv
import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "c7d2e9f4a1b8"
down_revision: str | None = "b9f1c7e4a2d8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _column_sort_key(col: str) -> int:
    digits = "".join(filter(str.isdigit, col))
    return int(digits) if digits else 0


def _raw_cells(path) -> list[dict[str, list[str]]]:
    """Raw option/must-have/except cells for each parsed requirement row.

    Mirrors ``load_requirements``'s column selection and row skipping so the
    list order matches the seeded ``position`` values.
    """
    rows: list[dict[str, list[str]]] = []
    with path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for raw in reader:
            lowered = {k.lower(): v for k, v in raw.items() if k is not None}
            if not (lowered.get("course_code") or "").strip():
                continue
            option_cols = sorted(
                (k for k in raw.keys() if k and k.lower().startswith("option")),
                key=_column_sort_key,
            )
            must_cols = sorted(
                (k for k in raw.keys() if k and k.lower().startswith("must have option")),
                key=_column_sort_key,
            )
            except_cols = sorted(
                (k for k in raw.keys() if k and k.lower().startswith("except")),
                key=_column_sort_key,
            )
            rows.append(
                {
                    "raw_options": [
                        (raw.get(col) or "").strip()
                        for col in option_cols
                        if (raw.get(col) or "").strip()
                    ],
                    "raw_must_haves": [
                        (raw.get(col) or "").strip()
                        for col in must_cols
                        if (raw.get(col) or "").strip()
                    ],
                    "raw_excepts": [
                        (raw.get(col) or "").strip()
                        for col in except_cols
                        if (raw.get(col) or "").strip()
                    ],
                }
            )
    return rows


def upgrade() -> None:
    for column in ("raw_options", "raw_must_haves", "raw_excepts"):
        op.add_column(
            "degree_audit_requirements",
            sa.Column(column, postgresql.JSONB(), nullable=True),
        )

    _backfill(op.get_bind())


def _backfill(conn) -> None:
    from backend.modules.courses.degree_audit.degree_audit import (
        REQUIREMENTS_BASE,
        discover_minor_requirements,
        discover_requirements_by_year,
    )

    update_with_year = sa.text(
        "UPDATE degree_audit_requirements "
        "SET raw_options = CAST(:ro AS jsonb), raw_must_haves = CAST(:rm AS jsonb), "
        "    raw_excepts = CAST(:re AS jsonb) "
        "WHERE program_type = :pt AND program_name = :pn AND year = :yr AND position = :pos"
    )
    update_without_year = sa.text(
        "UPDATE degree_audit_requirements "
        "SET raw_options = CAST(:ro AS jsonb), raw_must_haves = CAST(:rm AS jsonb), "
        "    raw_excepts = CAST(:re AS jsonb) "
        "WHERE program_type = :pt AND program_name = :pn AND year IS NULL AND position = :pos"
    )

    def apply(program_type: str, name: str, year: str | None, rows: list[dict]) -> None:
        for position, raw in enumerate(rows):
            params = {
                "pt": program_type,
                "pn": name,
                "ro": json.dumps(raw["raw_options"]),
                "rm": json.dumps(raw["raw_must_haves"]),
                "re": json.dumps(raw["raw_excepts"]),
                "pos": position,
            }
            if year is None:
                conn.execute(update_without_year, params)
            else:
                conn.execute(update_with_year, {**params, "yr": year})

    for year, majors in discover_requirements_by_year(REQUIREMENTS_BASE).items():
        for name, path in majors.items():
            apply("major", name, year, _raw_cells(path))

    for name, path in discover_minor_requirements(REQUIREMENTS_BASE).items():
        apply("minor", name, None, _raw_cells(path))


def downgrade() -> None:
    op.drop_column("degree_audit_requirements", "raw_excepts")
    op.drop_column("degree_audit_requirements", "raw_must_haves")
    op.drop_column("degree_audit_requirements", "raw_options")
