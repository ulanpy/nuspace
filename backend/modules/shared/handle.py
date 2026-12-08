"""Handle rules and auto-generation from `@nu.edu.kz` email addresses.

A handle addresses a Profile at `my.nuspace.kz/u/<handle>`. It obeys slug
syntax (`RESERVED_SLUGS`) plus `ACCOUNT_RESERVED_WORDS` so paths on the `my`
host (`/people`, `/pages`, `/create`, `/settings`, `/p`, `/t`, `/u`, ...) cannot
be claimed as handles.
"""

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.modules.shared.slug import RESERVED_SLUGS, validate_slug

# The `my` host's paths and words reserved for the account/profile namespace.
# Mirrors `ACCOUNT_RESERVED_WORDS` in `web/src/lib/profiles/constants.ts` and
# `validate_handle()` in Postgres.
ACCOUNT_RESERVED_WORDS = frozenset(
    {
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
    }
)

_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")
_ALL_RESERVED = RESERVED_SLUGS | ACCOUNT_RESERVED_WORDS


def validate_handle(handle: str) -> str:
    """Return the handle if it may be used, raise ValueError otherwise."""
    validate_slug(handle)
    if handle in ACCOUNT_RESERVED_WORDS:
        raise ValueError(f"'{handle}' is a reserved word and cannot be used as a handle")
    return handle


def base_handle_from_email(email: str) -> str:
    """Derive a valid, non-reserved base handle from an email address."""
    prefix = email.split("@", 1)[0].lower()
    slug = _NON_ALNUM_RE.sub("-", prefix).strip("-")[:50].rstrip("-")
    if not slug:
        slug = "user"
    if len(slug) < 3 or slug in _ALL_RESERVED:
        slug = f"{slug[:47].rstrip('-')}-nu"
    return slug


async def generate_unique_handle(email: str, session: AsyncSession) -> str:
    """Generate a handle unique in `users.handle` from an email address."""
    from backend.modules.auth.models import User

    base = base_handle_from_email(email)
    candidate = base
    suffix = 2
    while True:
        if candidate not in _ALL_RESERVED:
            result = await session.execute(select(User.sub).where(User.handle == candidate))
            if result.first() is None:
                return candidate
        max_base = 50 - 1 - len(str(suffix))
        trimmed = base[:max_base].rstrip("-") or "user"
        candidate = f"{trimmed}-{suffix}"
        suffix += 1
