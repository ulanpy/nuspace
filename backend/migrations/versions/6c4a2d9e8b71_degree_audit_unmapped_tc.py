"""Persist unmatched transfer credits in degree audit results.

Revision ID: 6c4a2d9e8b71
Revises: e4b7c9d2f1a3
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "6c4a2d9e8b71"
down_revision: str | None = "e4b7c9d2f1a3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "degree_audit_results",
        sa.Column(
            "unmapped_tc_courses",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )


def downgrade() -> None:
    op.drop_column("degree_audit_results", "unmapped_tc_courses")
