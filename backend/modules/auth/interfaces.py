from typing import Protocol

from backend.modules.auth.models import User


class ProfileSearchIndexer(Protocol):
    """Port for syncing newly created users to the profile search index."""

    async def index_user(self, user: User) -> None: ...
