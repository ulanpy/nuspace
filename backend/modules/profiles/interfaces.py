from typing import Protocol

from backend.modules.profiles.schemas import ProfilePageItem


class ProfilePagesReader(Protocol):
    """Port for reading a Profile owner's Pages filtered by `visible_to` (ADR 0003)."""

    async def list_visible_owned_pages(
        self, owner_sub: str, viewer: tuple[dict, dict]
    ) -> list[ProfilePageItem]: ...
