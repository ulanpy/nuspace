"""Add page_votes, page_saves, and pages.vote_score directory ranking index.

Revision ID: c4b8f1e2d3a9
Revises: a7c9e2d4f1b8
Create Date: 2026-12-10 04:35:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c4b8f1e2d3a9"
down_revision: str | None = "a7c9e2d4f1b8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "pages",
        sa.Column("vote_score", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index(
        "ix_pages_directory_ranking",
        "pages",
        [
            sa.text("vote_score DESC"),
            sa.text("updated_at DESC"),
            sa.text("created_at DESC"),
            "name",
            "slug",
        ],
    )

    op.create_table(
        "page_votes",
        sa.Column(
            "page_id",
            sa.BigInteger(),
            sa.ForeignKey("pages.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_sub",
            sa.String(),
            sa.ForeignKey("users.sub", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("value", sa.SmallInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("page_id", "user_sub"),
        sa.CheckConstraint("value IN (-1, 1)", name="chk_page_votes_value"),
    )
    op.create_index("ix_page_votes_page_id", "page_votes", ["page_id"])
    op.create_index("ix_page_votes_user_sub", "page_votes", ["user_sub"])

    op.create_table(
        "page_saves",
        sa.Column(
            "page_id",
            sa.BigInteger(),
            sa.ForeignKey("pages.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_sub",
            sa.String(),
            sa.ForeignKey("users.sub", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("page_id", "user_sub"),
    )
    op.create_index("ix_page_saves_page_id", "page_saves", ["page_id"])
    op.create_index(
        "ix_page_saves_user_created",
        "page_saves",
        ["user_sub", sa.text("created_at DESC")],
    )


def downgrade() -> None:
    op.drop_index("ix_page_saves_user_created", table_name="page_saves")
    op.drop_index("ix_page_saves_page_id", table_name="page_saves")
    op.drop_table("page_saves")

    op.drop_index("ix_page_votes_user_sub", table_name="page_votes")
    op.drop_index("ix_page_votes_page_id", table_name="page_votes")
    op.drop_table("page_votes")

    op.drop_index("ix_pages_directory_ranking", table_name="pages")
    op.drop_column("pages", "vote_score")
