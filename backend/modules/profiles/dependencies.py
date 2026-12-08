from collections import defaultdict

from fastapi import Depends
from sqlalchemy import select

from backend.common.dependencies import get_infra, get_uow
from backend.common.schemas import Infra
from backend.core.database.uow import UnitOfWork
from backend.modules.media.dependencies import get_media_service
from backend.modules.media.interfaces import ObjectStorage
from backend.modules.media.models import EntityType, Media, MediaFormat
from backend.modules.media.service import MediaService
from backend.modules.pages.models.page import Page, PageAdmin
from backend.modules.profiles.interfaces import ProfilePagesReader
from backend.modules.profiles.schemas import ProfilePageItem
from backend.modules.profiles.service import ProfileService
from backend.modules.shared.visibility import RecordVisibility, visible_to


class _DatabaseProfilePagesReader(ProfilePagesReader):
    """Reads owned Pages and enforces `visible_to` per ADR 0011."""

    def __init__(self, uow: UnitOfWork, storage: ObjectStorage) -> None:
        self._uow = uow
        self._storage = storage

    async def list_visible_owned_pages(
        self, owner_sub: str, viewer: tuple[dict, dict]
    ) -> list[ProfilePageItem]:
        async with self._uow:
            session = self._uow.session
            pages = list(
                (
                    await session.execute(
                        select(Page)
                        .where(Page.owner == owner_sub)
                        .order_by(Page.created_at.desc(), Page.id.desc())
                    )
                )
                .scalars()
                .all()
            )
            if not pages:
                return []

            page_ids = [page.id for page in pages]
            admin_rows = (
                await session.execute(
                    select(PageAdmin.page_id, PageAdmin.user_sub).where(
                        PageAdmin.page_id.in_(page_ids)
                    )
                )
            ).all()
            admins_by_page: dict[int, set[str]] = defaultdict(set)
            for page_id, user_sub in admin_rows:
                admins_by_page[page_id].add(user_sub)

            visible_pages = [
                page
                for page in pages
                if visible_to(
                    viewer,
                    RecordVisibility(
                        tier=page.visibility,
                        managers={owner_sub, *admins_by_page[page.id]},
                    ),
                )
            ]
            if not visible_pages:
                return []

            visible_ids = [page.id for page in visible_pages]
            banner_rows = (
                await session.execute(
                    select(Media)
                    .where(
                        Media.entity_type == EntityType.pages,
                        Media.entity_id.in_(visible_ids),
                        Media.media_format == MediaFormat.banner,
                    )
                    .order_by(Media.media_order.asc(), Media.id.asc())
                )
            ).scalars().all()
            banner_names: dict[int, str] = {}
            for media in banner_rows:
                banner_names.setdefault(media.entity_id, media.name)

        urls = iter(await self._storage.generate_download_urls(list(banner_names.values())))
        banner_urls = {page_id: next(urls) for page_id in banner_names}

        return [
            ProfilePageItem(
                id=page.id,
                slug=page.slug,
                name=page.name,
                description=page.description,
                visibility=page.visibility,
                banner=banner_urls.get(page.id),
            )
            for page in visible_pages
        ]


async def get_profile_service(
    infra: Infra = Depends(get_infra),
    uow: UnitOfWork = Depends(get_uow),
    media: MediaService = Depends(get_media_service),
) -> ProfileService:
    return ProfileService(
        uow=uow,
        storage=media.storage,
        meilisearch_client=infra.meilisearch_client,
        pages_reader=_DatabaseProfilePagesReader(uow=uow, storage=media.storage),
    )
