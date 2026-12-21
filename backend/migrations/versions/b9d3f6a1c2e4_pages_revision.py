"""pages carry a revision for optimistic concurrency

Every write through `PATCH /pages/{slug}` bumps it by one, and a caller that
sends the `base_revision` it read gets a 409 instead of silently overwriting a
newer save. Existing rows start at 1.

Revision ID: b9d3f6a1c2e4
Revises: 6c4a2d9e8b71
Create Date: 2026-12-15 00:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b9d3f6a1c2e4"
down_revision: Union[str, Sequence[str], None] = "6c4a2d9e8b71"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("pages", sa.Column("revision", sa.Integer(), nullable=False, server_default="1"))


def downgrade() -> None:
    op.drop_column("pages", "revision")
