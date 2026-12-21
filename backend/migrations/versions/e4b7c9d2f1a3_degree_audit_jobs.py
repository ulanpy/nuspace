"""Add asynchronous degree-audit jobs.

Revision ID: e4b7c9d2f1a3
Revises: c7d2e9f4a1b8
Create Date: 2026-12-21 02:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "e4b7c9d2f1a3"
down_revision: str | None = "c7d2e9f4a1b8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "degree_audit_jobs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("student_sub", sa.String(), nullable=False),
        sa.Column("source", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default=sa.text("'queued'")),
        sa.Column("admission_year", sa.String(length=16), nullable=False),
        sa.Column("majors", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("minors", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("request_hash", sa.String(length=64), nullable=False),
        sa.Column("input_prefix", sa.String(length=256), nullable=False),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.ForeignKeyConstraint(["student_sub"], ["users.sub"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_degree_audit_jobs_student_sub", "degree_audit_jobs", ["student_sub"])
    op.create_index("ix_degree_audit_jobs_status_created", "degree_audit_jobs", ["status", "created_at"])
    op.create_index(
        "uq_degree_audit_jobs_active_request",
        "degree_audit_jobs",
        ["student_sub", "request_hash"],
        unique=True,
        postgresql_where=sa.text("status IN ('queued', 'running')"),
    )


def downgrade() -> None:
    op.drop_index("uq_degree_audit_jobs_active_request", table_name="degree_audit_jobs")
    op.drop_index("ix_degree_audit_jobs_status_created", table_name="degree_audit_jobs")
    op.drop_index("ix_degree_audit_jobs_student_sub", table_name="degree_audit_jobs")
    op.drop_table("degree_audit_jobs")
