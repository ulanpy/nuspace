"""Unified `my` host, structured Profiles, and curated `page_templates`.

Revision ID: f3a1b2c4d5e6
Revises: 8a4bf07c61de
Create Date: 2026-12-08 22:15:00.000000

"""

import re
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "f3a1b2c4d5e6"
down_revision: Union[str, Sequence[str], None] = "8a4bf07c61de"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_RESERVED_SLUGS = {
    "edit",
    "admin",
    "new",
    "create",
    "settings",
    "about",
    "terms-of-service",
    "privacy-policy",
    "pages",
    "users",
    "events",
    "courses",
    "opportunities",
    "profile",
    "api",
    "ws",
    "assets",
    "favicon.ico",
    "index.html",
    "404.html",
    "_hosts",
    "gcs",
    "src",
    "node_modules",
    "data",
    "favicon.svg",
}

_ACCOUNT_RESERVED_WORDS = (
    "account",
    "admin",
    "create",
    "discover",
    "edit",
    "me",
    "my",
    "nuspace",
    "p",
    "pages",
    "people",
    "profile",
    "settings",
    "t",
    "u",
)

_ALL_RESERVED = _RESERVED_SLUGS | set(_ACCOUNT_RESERVED_WORDS)
_SLUG_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")


def _validate_handle_sql() -> str:
    words = ", ".join(f"'{word}'" for word in _ACCOUNT_RESERVED_WORDS)
    return f"""
        CREATE OR REPLACE FUNCTION validate_handle(handle TEXT)
        RETURNS BOOLEAN AS $$
        BEGIN
            IF NOT validate_slug(handle) THEN
                RETURN false;
            END IF;
            RETURN NOT (handle = ANY (ARRAY[{words}]::TEXT[]));
        END;
        $$ LANGUAGE plpgsql IMMUTABLE;
    """


def _is_valid_handle(value: str | None) -> bool:
    if not value or len(value) < 3 or len(value) > 50:
        return False
    if not _SLUG_RE.match(value):
        return False
    return value not in _ALL_RESERVED


def _base_handle_from_email(email: str) -> str:
    prefix = email.split("@", 1)[0].lower()
    slug = _NON_ALNUM_RE.sub("-", prefix).strip("-")[:50].rstrip("-")
    if not slug:
        slug = "user"
    if len(slug) < 3 or slug in _ALL_RESERVED:
        slug = f"{slug[:47].rstrip('-')}-nu"
    return slug


def _next_unique_handle(email: str, taken: set[str]) -> str:
    base = _base_handle_from_email(email)
    candidate = base
    suffix = 2
    while candidate in taken or candidate in _ALL_RESERVED:
        max_base = 50 - 1 - len(str(suffix))
        trimmed = base[:max_base].rstrip("-") or "user"
        candidate = f"{trimmed}-{suffix}"
        suffix += 1
    taken.add(candidate)
    return candidate


def upgrade() -> None:
    op.add_column("users", sa.Column("bio", sa.Text(), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "links",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )
    op.drop_column("users", "profile_content")

    op.execute(
        "UPDATE users SET profile_visibility = 'internal' WHERE profile_visibility = 'private'"
    )
    op.alter_column(
        "users",
        "profile_visibility",
        existing_type=postgresql.ENUM(
            "private", "internal", "public", name="page_visibility", create_type=False
        ),
        nullable=False,
        server_default="internal",
    )

    op.execute(_validate_handle_sql())

    conn = op.get_bind()
    rows = conn.execute(
        sa.text("SELECT sub, email, handle FROM users ORDER BY created_at ASC, sub ASC")
    ).fetchall()
    taken: set[str] = {row.handle for row in rows if _is_valid_handle(row.handle)}
    for row in rows:
        if not _is_valid_handle(row.handle):
            new_handle = _next_unique_handle(row.email or row.sub, taken)
            conn.execute(
                sa.text("UPDATE users SET handle = :handle WHERE sub = :sub"),
                {"handle": new_handle, "sub": row.sub},
            )

    op.alter_column("users", "handle", existing_type=sa.Text(), nullable=False)
    op.create_check_constraint("chk_users_handle", "users", "validate_handle(handle)")

    op.create_table(
        "page_templates",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "page_content",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("thumbnail", sa.Text(), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("validate_slug(slug)", name="chk_page_templates_slug"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )


def downgrade() -> None:
    op.drop_table("page_templates")
    op.drop_constraint("chk_users_handle", "users", type_="check")
    op.alter_column("users", "handle", existing_type=sa.Text(), nullable=True)
    op.execute("DROP FUNCTION IF EXISTS validate_handle(TEXT)")
    op.alter_column(
        "users",
        "profile_visibility",
        existing_type=postgresql.ENUM(
            "private", "internal", "public", name="page_visibility", create_type=False
        ),
        nullable=False,
        server_default="private",
    )
    op.add_column(
        "users",
        sa.Column("profile_content", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.drop_column("users", "links")
    op.drop_column("users", "bio")
