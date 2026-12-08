from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.modules.auth.models import User, UserScope
from backend.modules.auth.schemas import UserSchema
from backend.modules.shared.handle import generate_unique_handle


class UserRepository:
    def __init__(self, db_session: AsyncSession):
        self.db_session = db_session

    async def upsert_with_created(self, user_schema: UserSchema) -> tuple[User, bool]:
        result = await self.db_session.execute(
            select(User).filter(or_(User.sub == user_schema.sub, User.email == user_schema.email))
        )
        user_db = result.scalars().first()
        created = False

        if user_db:
            for key, value in user_schema.model_dump().items():
                if key not in ("role", "scope") and value is not None:
                    setattr(user_db, key, value)
        else:
            handle = await generate_unique_handle(str(user_schema.email), self.db_session, User)
            user_db = User(**user_schema.model_dump(), handle=handle)
            self.db_session.add(user_db)
            created = True

        await self.db_session.flush()
        await self.db_session.refresh(user_db, attribute_names=["department"])
        return user_db, created

    async def upsert(self, user_schema: UserSchema) -> User:
        user_db, _ = await self.upsert_with_created(user_schema)
        return user_db

    async def get_by_sub(self, sub: str) -> User | None:
        result = await self.db_session.execute(select(User).where(User.sub == sub))
        return result.scalars().first()

    async def set_event_notifications(self, sub: str, enabled: bool) -> User | None:
        user = await self.get_by_sub(sub)
        if user is None:
            return None
        user.event_notifications = enabled
        await self.db_session.flush()
        await self.db_session.refresh(user)
        return user

    async def update_scope(self, sub: str, scope: UserScope) -> User | None:
        user = await self.get_by_sub(sub)
        if user is None:
            return None
        user.scope = scope
        await self.db_session.flush()
        await self.db_session.refresh(user)
        return user
