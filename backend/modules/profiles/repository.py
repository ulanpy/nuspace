from collections.abc import Collection

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.modules.auth.models import User
from backend.modules.pages.models.page import PageVisibility
from backend.modules.profiles.constants import ProfileSort


class ProfileRepository:
    """A Profile is columns on `users`, so this reads and writes `users` rows."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_by_sub(self, sub: str) -> User | None:
        result = await self.session.execute(select(User).where(User.sub == sub))
        return result.scalars().first()

    async def get_by_handle(self, handle: str) -> User | None:
        result = await self.session.execute(select(User).where(User.handle == handle))
        return result.scalars().first()

    @staticmethod
    def _directory_order(sort: ProfileSort | None) -> list:
        if sort == ProfileSort.newest:
            return [User.created_at.desc(), User.sub.asc()]
        return [User.name.asc(), User.surname.asc(), User.handle.asc(), User.sub.asc()]

    async def list_listed(
        self,
        *,
        tiers: Collection[PageVisibility],
        keyword: str | None,
        page: int,
        size: int,
        sort: ProfileSort | None = None,
    ) -> tuple[list[User], int]:
        """The People directory: Profiles in `tiers`, matching `visible_to`.

        Name A-Z by default; `newest` orders by `created_at` desc. `sub` is the
        final tiebreaker so OFFSET pagination is stable.
        """
        conditions = [User.profile_visibility.in_(tiers)]
        if keyword:
            needle = (
                "%"
                + keyword.strip()
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_")
                + "%"
            )
            conditions.append(
                or_(
                    User.name.ilike(needle, escape="\\"),
                    User.surname.ilike(needle, escape="\\"),
                    func.concat(User.name, " ", User.surname).ilike(needle, escape="\\"),
                    User.handle.ilike(needle, escape="\\"),
                    User.bio.ilike(needle, escape="\\"),
                )
            )
        stmt = (
            select(User)
            .where(*conditions)
            .order_by(*self._directory_order(sort))
            .offset((max(1, page) - 1) * size)
            .limit(size)
        )
        users = list((await self.session.execute(stmt)).scalars().all())
        count_stmt = select(func.count()).select_from(User).where(*conditions)
        return users, (await self.session.execute(count_stmt)).scalar() or 0

    async def handle_taken(self, handle: str, *, by_other_than: str) -> bool:
        result = await self.session.execute(
            select(User.sub).where(User.handle == handle, User.sub != by_other_than)
        )
        return result.first() is not None

    async def flush(self) -> None:
        await self.session.flush()
