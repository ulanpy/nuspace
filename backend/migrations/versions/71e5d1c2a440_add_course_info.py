"""Add course identities and curriculum information."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "71e5d1c2a440"
down_revision = "c9d0e1f2a3b4"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "course_info",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(128), nullable=False, unique=True),
        sa.Column("title", sa.String(512), nullable=False),
        sa.Column("aliases", postgresql.JSONB(), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("syllabus", postgresql.JSONB()),
        sa.Column("source_url", sa.Text()),
        sa.Column("source_updated", sa.String(128)),
    )
    op.create_table(
        "course_info_codes",
        sa.Column("code", sa.String(128), primary_key=True),
        sa.Column(
            "course_info_id",
            sa.Integer(),
            sa.ForeignKey("course_info.id", ondelete="CASCADE"),
            nullable=False,
        ),
    )
    op.create_index("ix_course_info_codes_course_info_id", "course_info_codes", ["course_info_id"])
    op.add_column(
        "grade_reports",
        sa.Column(
            "course_info_id",
            sa.Integer(),
            sa.ForeignKey("course_info.id", name="fk_grade_reports_course_info_id"),
        ),
    )
    op.create_index("ix_grade_reports_course_info_id", "grade_reports", ["course_info_id"])


def downgrade():
    op.drop_index("ix_grade_reports_course_info_id", table_name="grade_reports")
    op.drop_constraint("fk_grade_reports_course_info_id", "grade_reports", type_="foreignkey")
    op.drop_column("grade_reports", "course_info_id")
    op.drop_table("course_info_codes")
    op.drop_table("course_info")
