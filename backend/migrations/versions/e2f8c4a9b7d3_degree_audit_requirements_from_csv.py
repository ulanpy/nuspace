"""Move degree-audit requirements from CSV files into Postgres.

Creates ``degree_audit_requirements`` (one row per parsed requirement) and
``degree_audit_special_requirements`` (the ``key -> [values]`` pools such as
``SOCELECTIVE`` and ``DSMATH``), then seeds both from the existing CSVs under
``backend/modules/courses/degree_audit/requirements/``.

The seed reuses the same parser the audit engine uses, so the stored rows are
the exact ``Requirement`` objects (already encoded/expanded) the engine
consumes. The CSVs remain the source of truth for the one-time import.

Revision ID: e2f8c4a9b7d3
Revises: 4f8e1a2b9c3d
Create Date: 2026-12-17 12:55:00.000000
"""

import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "e2f8c4a9b7d3"
down_revision: str | None = "4f8e1a2b9c3d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "degree_audit_requirements",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("program_type", sa.String(16), nullable=False),
        sa.Column("program_name", sa.String(256), nullable=False),
        sa.Column("year", sa.String(16), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("course_id", sa.String(64), nullable=True),
        sa.Column("course_code", sa.String(128), nullable=False),
        sa.Column("course_name", sa.String(512), nullable=True),
        sa.Column("credits_need", sa.Float(), nullable=False, server_default=sa.text("0")),
        sa.Column("min_grade", sa.String(16), nullable=False, server_default=sa.text("'D'")),
        sa.Column("comments", sa.Text(), nullable=True),
        sa.Column(
            "options", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column(
            "must_haves", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column(
            "must_have_grades",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "excepts", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
    )
    op.create_index(
        "ix_degree_audit_requirements_program",
        "degree_audit_requirements",
        ["program_type", "program_name", "year"],
    )

    op.create_table(
        "degree_audit_special_requirements",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("key", sa.String(128), nullable=False),
        sa.Column("year", sa.String(16), nullable=True),
        sa.Column(
            "values", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
    )
    op.create_index(
        "ix_degree_audit_special_requirements_year_key",
        "degree_audit_special_requirements",
        ["year", "key"],
    )

    _seed(conn=op.get_bind())


def _seed(conn) -> None:
    # Imported lazily so the migration stays importable without touching the
    # parser (which pulls in pdfplumber/pypdf). Alembic's env.py already imports
    # the full model graph, so this is consistent with existing seed migrations.
    from backend.modules.courses.degree_audit.degree_audit import (
        REQUIREMENTS_BASE,
        discover_minor_requirements,
        discover_requirements_by_year,
        load_requirements,
        load_special_requirements,
    )

    special_dir = REQUIREMENTS_BASE / "additional_tables"

    # Special tables (global pools) -> one row per key.
    special_map = load_special_requirements(special_dir)
    insert_special = sa.text(
        "INSERT INTO degree_audit_special_requirements (key, year, values) "
        "VALUES (:key, NULL, CAST(:values AS jsonb))"
    )
    for key in sorted(special_map):
        conn.execute(insert_special, {"key": key, "values": json.dumps(special_map[key])})

    insert_requirement = sa.text(
        "INSERT INTO degree_audit_requirements "
        "(program_type, program_name, year, position, course_id, course_code, course_name, "
        " credits_need, min_grade, comments, options, must_haves, must_have_grades, excepts) "
        "VALUES (:program_type, :program_name, :year, :position, :course_id, :course_code, "
        " :course_name, :credits_need, :min_grade, :comments, CAST(:options AS jsonb), "
        " CAST(:must_haves AS jsonb), CAST(:must_have_grades AS jsonb), CAST(:excepts AS jsonb))"
    )

    def insert_req(
        program_type: str, program_name: str, year: str | None, req, position: int
    ) -> None:
        conn.execute(
            insert_requirement,
            {
                "program_type": program_type,
                "program_name": program_name,
                "year": year,
                "position": position,
                "course_id": req.course_id or None,
                "course_code": req.course_code,
                "course_name": req.course_name or None,
                "credits_need": req.credits_need,
                "min_grade": req.min_grade,
                "comments": req.comments or None,
                "options": json.dumps(req.options),
                "must_haves": json.dumps(req.must_haves),
                "must_have_grades": json.dumps(req.must_have_grades),
                "excepts": json.dumps(req.excepts),
            },
        )

    # Majors, keyed by admission year.
    catalog = discover_requirements_by_year(REQUIREMENTS_BASE)
    for year in sorted(catalog):
        for name in sorted(catalog[year]):
            reqs = load_requirements(
                catalog[year][name], special_dir=special_dir, admission_year=year
            )
            for position, req in enumerate(reqs):
                insert_req("major", name, year, req, position)

    # Minors are not year-scoped; match the current service (admission_year="2025").
    minors = discover_minor_requirements(REQUIREMENTS_BASE)
    for name in sorted(minors):
        reqs = load_requirements(minors[name], special_dir=special_dir, admission_year="2025")
        for position, req in enumerate(reqs):
            insert_req("minor", name, None, req, position)


def downgrade() -> None:
    op.drop_index(
        "ix_degree_audit_special_requirements_year_key",
        table_name="degree_audit_special_requirements",
    )
    op.drop_table("degree_audit_special_requirements")
    op.drop_index("ix_degree_audit_requirements_program", table_name="degree_audit_requirements")
    op.drop_table("degree_audit_requirements")
