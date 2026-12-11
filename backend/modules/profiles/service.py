from fastapi import HTTPException, status
from httpx import AsyncClient

from backend.core.database.uow import UnitOfWork
from backend.modules.auth.models import User
from backend.modules.media.interfaces import ObjectStorage
from backend.modules.profiles import schemas
from backend.modules.profiles.constants import ProfileSort
from backend.modules.profiles.interfaces import ProfilePagesReader
from backend.modules.profiles.media import ProfileMediaSlot, is_own_upload
from backend.modules.profiles.repository import ProfileRepository
from backend.modules.profiles.search_indexes import PROFILES_INDEX
from backend.modules.shared.visibility import RecordVisibility, tiers_open_to, visible_to

HANDLE_TAKEN_DETAIL = "That handle is already taken. Choose a different one."
PROFILE_NOT_FOUND_DETAIL = "Profile not found"


class ProfileService:
    def __init__(
        self,
        uow: UnitOfWork,
        storage: ObjectStorage,
        meilisearch_client: AsyncClient,
        pages_reader: ProfilePagesReader | None = None,
    ):
        self.uow = uow
        self.storage = storage
        self.meilisearch_client = meilisearch_client
        self.pages_reader = pages_reader

    @staticmethod
    def _links(user: User) -> list[schemas.ProfileLink]:
        return [schemas.ProfileLink.model_validate(item) for item in (user.links or [])]

    async def _settings(self, user: User) -> schemas.ProfileSettingsResponse:
        picture, banner = await self._urls(user)
        return schemas.ProfileSettingsResponse(
            handle=user.handle,
            visibility=user.profile_visibility,
            bio=user.bio,
            links=self._links(user),
            picture=picture,
            banner=banner,
        )

    async def _urls(self, user: User) -> tuple[str | None, str | None]:
        """Download URLs for the custom picture and banner, in that order.

        The picture falls back to the sign-in avatar; the banner has no fallback.
        """
        names = [name for name in (user.profile_picture, user.profile_banner) if name]
        urls = iter(await self.storage.generate_download_urls(names))
        picture = next(urls) if user.profile_picture else user.picture or None
        banner = next(urls) if user.profile_banner else None
        return picture, banner

    async def _own(self, repo: ProfileRepository, sub: str) -> User:
        user = await repo.get_by_sub(sub)
        if user is None:
            # Signed in without a `users` row: the app token is issued only after
            # the row is ensured, so this is an account deleted mid-session.
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        return user

    async def get_settings(self, sub: str) -> schemas.ProfileSettingsResponse:
        async with self.uow:
            user = await self._own(self.uow.get_repo(ProfileRepository), sub)
            return await self._settings(user)

    async def update_settings(
        self, sub: str, update: schemas.ProfileSettingsUpdate
    ) -> schemas.ProfileSettingsResponse:
        """Update handle, visibility, bio, or links for the viewer's Profile."""
        async with self.uow:
            repo = self.uow.get_repo(ProfileRepository)
            user = await self._own(repo, sub)
            if "handle" in update.model_fields_set and update.handle is not None:
                if await repo.handle_taken(update.handle, by_other_than=sub):
                    raise_handle_taken()
                user.handle = update.handle
            if update.visibility is not None:
                user.profile_visibility = update.visibility
            if "bio" in update.model_fields_set:
                user.bio = update.bio
            if "links" in update.model_fields_set and update.links is not None:
                user.links = [link.model_dump() for link in update.links]
            await repo.flush()
            response = await self._settings(user)
        # After the commit, so the index never gets ahead of the row it indexes.
        await PROFILES_INDEX.upsert(self.meilisearch_client, user)
        return response

    async def confirm_media(
        self, sub: str, slot: ProfileMediaSlot, filename: str
    ) -> schemas.ProfileSettingsResponse:
        """Point the picture or banner at an object the viewer just uploaded."""
        if not is_own_upload(slot, sub, filename):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="That upload was not issued to you",
            )
        column = "profile_picture" if slot == "picture" else "profile_banner"
        async with self.uow:
            repo = self.uow.get_repo(ProfileRepository)
            user = await self._own(repo, sub)
            replaced = getattr(user, column)
            setattr(user, column, filename)
            await repo.flush()
            response = await self._settings(user)
        if replaced and replaced != filename:
            await self.storage.delete_object(replaced)
        return response

    async def delete_media(
        self, sub: str, slot: ProfileMediaSlot
    ) -> schemas.ProfileSettingsResponse:
        """Clear the viewer's custom picture or banner and delete the old object."""
        column = "profile_picture" if slot == "picture" else "profile_banner"
        async with self.uow:
            repo = self.uow.get_repo(ProfileRepository)
            user = await self._own(repo, sub)
            replaced = getattr(user, column)
            setattr(user, column, None)
            await repo.flush()
            response = await self._settings(user)
        if replaced:
            await self.storage.delete_object(replaced)
        return response

    async def list_directory(
        self,
        viewer: tuple[dict, dict],
        *,
        keyword: str | None,
        page: int,
        size: int,
        sort: ProfileSort | None = None,
    ) -> schemas.ProfileList:
        """The People directory: Profiles this viewer may open, and only those."""
        async with self.uow:
            users, total = await self.uow.get_repo(ProfileRepository).list_listed(
                tiers=tiers_open_to(viewer), keyword=keyword, page=page, size=size, sort=sort
            )
            users = [
                user
                for user in users
                if visible_to(
                    viewer,
                    RecordVisibility(tier=user.profile_visibility, managers={user.sub}),
                )
            ]
            custom = [user.profile_picture for user in users if user.profile_picture]
            urls = dict(zip(custom, await self.storage.generate_download_urls(custom)))
            return schemas.ProfileList(
                items=[
                    schemas.ProfileListItem(
                        handle=user.handle,
                        name=user.name,
                        surname=user.surname,
                        bio=user.bio,
                        picture=urls.get(user.profile_picture) or user.picture or None,
                    )
                    for user in users
                ],
                total_pages=max(1, -(-total // size)),
                total=total,
                page=page,
                size=size,
                has_next=page * size < total,
            )

    async def read(self, handle: str, viewer: tuple[dict, dict]) -> schemas.ProfileResponse:
        """A structured Profile by handle, 404 when missing, or private stub when hidden."""
        async with self.uow:
            user = await self.uow.get_repo(ProfileRepository).get_by_handle(handle)
            if user is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail=PROFILE_NOT_FOUND_DETAIL
                )
            if not visible_to(
                viewer, RecordVisibility(tier=user.profile_visibility, managers={user.sub})
            ):
                return schemas.ProfileResponse(
                    handle=user.handle,
                    name=user.name,
                    surname=user.surname,
                    bio=None,
                    links=[],
                    picture=None,
                    banner=None,
                    pages=[],
                    can_edit=False,
                    is_private=True,
                )
            picture, banner = await self._urls(user)
            links = self._links(user)
            user_sub = user.sub
            user_name = user.name
            user_surname = user.surname
            user_bio = user.bio
        pages = (
            await self.pages_reader.list_visible_owned_pages(user_sub, viewer)
            if self.pages_reader is not None
            else []
        )
        return schemas.ProfileResponse(
            handle=handle,
            name=user_name,
            surname=user_surname,
            bio=user_bio,
            links=links,
            picture=picture,
            banner=banner,
            pages=pages,
            can_edit=viewer[0].get("sub") == user_sub,
            is_private=False,
        )


def raise_handle_taken() -> None:
    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=HANDLE_TAKEN_DETAIL)
