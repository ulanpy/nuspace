"""Add searchable syllabus sections for Course Info."""

import sqlalchemy as sa
from alembic import op

revision = "6a92b7c13d01"
down_revision = "f3a1b2c4d5e6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "course_info_chunks",
        sa.Column("id", sa.String(96), primary_key=True),
        sa.Column(
            "course_info_id",
            sa.Integer(),
            sa.ForeignKey("course_info.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("course_code", sa.String(128), nullable=False),
        sa.Column("course_title", sa.String(512), nullable=False),
        sa.Column("section_title", sa.Text(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
    )
    op.create_index(
        "ix_course_info_chunks_course_info_id", "course_info_chunks", ["course_info_id"]
    )


def downgrade() -> None:
    op.execute("DELETE FROM search_embeddings WHERE source = 'course_info_chunk'")
    op.drop_table("course_info_chunks")
