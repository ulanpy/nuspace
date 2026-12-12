"""Require a recorded choice before publishing a profile."""

import sqlalchemy as sa
from alembic import op

revision = "2a9f6b3c8d17"
down_revision = "1de7a427bc31"
branch_labels = None
depends_on = None

_CHECK = "ck_users_profile_publication"


def upgrade() -> None:
    op.add_column("users", sa.Column("profile_publication_version", sa.Text()))
    op.add_column("users", sa.Column("profile_publication_decided_at", sa.DateTime(timezone=True)))
    op.execute(
        "UPDATE users SET profile_visibility = 'private' WHERE profile_visibility <> 'private'"
    )
    op.alter_column("users", "profile_visibility", server_default="private")
    op.create_check_constraint(
        _CHECK,
        "users",
        "profile_visibility = 'private' OR "
        "(profile_publication_version IS NOT NULL AND profile_publication_decided_at IS NOT NULL)",
    )


def downgrade() -> None:
    op.drop_constraint(_CHECK, "users", type_="check")
    op.alter_column("users", "profile_visibility", server_default="internal")
    op.drop_column("users", "profile_publication_decided_at")
    op.drop_column("users", "profile_publication_version")
