from fastapi import Request

from backend.common.og import Card, canonical_url, one_line, readable
from backend.modules.profiles.service import ProfileService


async def profile_card(
    request: Request, handle: str, user, profile_service: ProfileService
) -> Card | None:
    """The card for `my.nuspace.kz/u/<handle>`, or None when `visible_to` denies."""
    profile = await readable(profile_service.read(handle, user))
    if profile is None or profile.is_private:
        return None
    full_name = " ".join(part for part in (profile.name, profile.surname) if part).strip()
    title = full_name or f"@{profile.handle}"
    description = one_line(profile.bio, 220) if profile.bio else f"@{profile.handle} on Nuspace."
    return Card(
        title=title,
        description=description,
        url=canonical_url(request, f"/u/{profile.handle}"),
        image=profile.banner or profile.picture,
        link_text="View profile",
    )
