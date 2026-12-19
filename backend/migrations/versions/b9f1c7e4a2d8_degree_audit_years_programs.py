"""Track degree-audit years and programs explicitly.

Adds ``degree_audit_years`` (one row per admission year) and
``degree_audit_programs`` (one row per major/minor) so the admin panel can list
and create empty years/programs before any requirement rows exist. Both are
seeded from the already-imported ``degree_audit_requirements``.

Revision ID: b9f1c7e4a2d8
Revises: e2f8c4a9b7d3
Create Date: 2026-12-17 13:45:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b9f1c7e4a2d8"
down_revision: str | None = "e2f8c4a9b7d3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "degree_audit_years",
        sa.Column("year", sa.String(16), primary_key=True),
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

    op.create_table(
        "degree_audit_programs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("program_type", sa.String(16), nullable=False),
        sa.Column("program_name", sa.String(256), nullable=False),
        sa.Column("year", sa.String(16), nullable=True),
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
        "ix_degree_audit_programs_key",
        "degree_audit_programs",
        ["program_type", "program_name", "year"],
    )

    op.execute(
        "INSERT INTO degree_audit_years (year) "
        "SELECT DISTINCT year FROM degree_audit_requirements "
        "WHERE program_type = 'major' AND year IS NOT NULL"
    )
    op.execute(
        "INSERT INTO degree_audit_programs (program_type, program_name, year) "
        "SELECT DISTINCT program_type, program_name, year FROM degree_audit_requirements"
    )


def downgrade() -> None:
    op.drop_index("ix_degree_audit_programs_key", table_name="degree_audit_programs")
    op.drop_table("degree_audit_programs")
    op.drop_table("degree_audit_years")
