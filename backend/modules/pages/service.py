import hashlib
import secrets
from typing import List, Literal

from fastapi import HTTPException, status

from backend.common.schemas import Infra, ShortUserResponse
from backend.common.utils import response_builder
from backend.common.utils.enums import ResourceAction
from backend.core.database.uow import UnitOfWork
from backend.modules.auth.dependencies import is_guest
from backend.modules.media.models import EntityType, Media, MediaFormat
from backend.modules.media.schemas import MediaResponse
from backend.modules.pages import schemas
from backend.modules.pages.blocks.validator import (
    PageContentValidationError,
    validate_page_content,
)
from backend.modules.pages.constants import (
    MAX_PAGE_IMAGES,
    MAX_PAGES_PER_OWNER,
    PAGE_CONTENT_INVALID_CODE,
    PAGE_REVISION_CONFLICT_CODE,
    PageAdminSort,
    PageRole,
    PageSort,
    SavedPageSort,
)
from backend.modules.pages.content_text import page_content_text
from backend.modules.pages.interfaces import MediaAttachmentResolver
from backend.modules.pages.models.page import Page, PageAdmin, PageVisibility
from backend.modules.pages.policy import PagePolicy, page_visibility
from backend.modules.pages.repository import PageRepository
from backend.modules.pages.utils import get_page_permissions
from backend.modules.shared.media_ownership import delete_owned_media
from backend.modules.shared.visibility import tiers_open_to, visible_to


class PageService:
    def __init__(
        self,
        uow: UnitOfWork,
        media_attachment_resolver: MediaAttachmentResolver,
    ):
        self.uow = uow
        self.media_attachment_resolver = media_attachment_resolver

    async def _ensure_user_exists(self, sub: str) -> None:
        async with self.uow:
            if await self.uow.get_repo(PageRepository).get_user_by_sub(sub) is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    async def _load_page_and_policy(
        self, slug: str, user: tuple[dict, dict]
    ) -> tuple[Page, PagePolicy]:
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            page = await repo.get_by_slug(slug)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            is_page_admin = await repo.is_admin(page.id, user[0]["sub"])
        return page, PagePolicy(user=user, is_page_admin=is_page_admin)

    @staticmethod
    def _clean_content(page_content: dict) -> tuple[dict, str]:
        """The sanitized document and the search text derived from it.

        Raises a 422 listing every problem. Callers run it after their
        permission checks and before any write or side effect.
        """
        try:
            cleaned = validate_page_content(page_content, mode="editor")
        except PageContentValidationError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail={
                    "code": PAGE_CONTENT_INVALID_CODE,
                    "message": "The page content is not valid. See errors for what to change.",
                    "errors": exc.to_list(),
                },
            ) from exc
        return cleaned, page_content_text(cleaned)

    @staticmethod
    def _build_admin_link_url(infra: Infra, page: Page, raw_token: str) -> str:
        origin = infra.config.service_origin("my")
        return f"{origin}/p/{page.slug}?admin={raw_token}"

    async def create_page(
        self, infra: Infra, page_data: schemas.PageCreateRequest, user: tuple[dict, dict]
    ) -> schemas.PageResponse:
        await PagePolicy(user=user).check_permission(
            action=ResourceAction.CREATE, page_data=page_data
        )

        owner_sub = user[0].get("sub") if page_data.owner == "me" else page_data.owner
        await self._ensure_user_exists(owner_sub)

        # `content_text` is never taken from the client: it is derived from the
        # cleaned document, so search can only find text the Page really shows.
        cleaned, content_text = self._clean_content(page_data.page_content)
        page_data.page_content = cleaned
        page_data.content_text = content_text

        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            owned = await repo.count_owned_pages(owner_sub)
            if owned >= MAX_PAGES_PER_OWNER:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"This account already owns the maximum of {MAX_PAGES_PER_OWNER} pages."
                    ),
                )
            page_data.owner = owner_sub
            page: Page = await repo.add_page(page_data)
        await repo.upsert_search(infra.meilisearch_client, page)
        return await self._build_page_response(page, infra, user)

    def _with_clean_content(self, new_data: schemas.PageUpdateRequest) -> schemas.PageUpdateRequest:
        """`new_data` with `page_content` cleaned and `content_text` derived from it.

        A `content_text` sent without `page_content` is dropped, as is a null
        `page_content` (the column is not nullable).
        """
        new_data = new_data.model_copy()
        fields_set = new_data.model_fields_set
        fields_set.discard("content_text")
        if new_data.page_content is None:
            fields_set.discard("page_content")
            return new_data
        if "page_content" in fields_set:
            cleaned, content_text = self._clean_content(new_data.page_content)
            new_data.page_content = cleaned
            new_data.content_text = content_text
            fields_set.add("content_text")
        return new_data

    @staticmethod
    async def _revision_conflict(repo: PageRepository, page_id: int) -> HTTPException:
        """The 409 for a stale `base_revision` (a 404 if the Page is gone)."""
        current = await repo.get_revision(page_id)
        if current is None:
            return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": PAGE_REVISION_CONFLICT_CODE,
                "message": "This Page was changed elsewhere. Reload to see the latest version.",
                "current_revision": current,
            },
        )

    async def update_page(
        self,
        infra: Infra,
        slug: str,
        new_data: schemas.PageUpdateRequest,
        user: tuple[dict, dict],
    ) -> schemas.PageResponse:
        media_ids_to_delete = new_data.media_ids_to_delete or []
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            page = await repo.get_by_slug(slug)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            is_page_admin = await repo.is_admin(page.id, user[0]["sub"])
            await PagePolicy(user=user, is_page_admin=is_page_admin).check_permission(
                action=ResourceAction.UPDATE, page=page, page_data=new_data
            )
            new_data = self._with_clean_content(new_data)
            updated = await repo.update_page(
                page=page, new_data=new_data, base_revision=new_data.base_revision
            )
            if updated is None:
                # Raised inside the unit of work, before the index upsert and the
                # media deletion below: a rejected write has no side effects.
                raise await self._revision_conflict(repo, page.id)
            page = updated
        await repo.upsert_search(infra.meilisearch_client, page)

        if media_ids_to_delete:
            await self._delete_page_media(infra, page, media_ids_to_delete)

        return await self._build_page_response(page, infra, user)

    async def authorize_media_upload(
        self, page_id: int, user: tuple[dict, dict], count: int = 1
    ) -> None:
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            page = await repo.get_by_id(page_id)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            is_page_admin = await repo.is_admin(page.id, user[0]["sub"])
            await PagePolicy(user=user, is_page_admin=is_page_admin).check_permission(
                action=ResourceAction.UPDATE, page=page
            )
            existing = await repo.count_page_images(page_id)
        # ponytail: the count is read before GCS's Pub/Sub hook inserts the rows,
        # so two concurrent batches can overshoot the cap by `count`. Acceptable;
        # enforce it again on the media row if that ever matters.
        if existing + count > MAX_PAGE_IMAGES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"A page can have at most {MAX_PAGE_IMAGES} content images; "
                    f"this page already has {existing}."
                ),
            )

    async def _delete_page_media(
        self,
        infra: Infra,
        page: Page,
        media_ids: List[int],
    ) -> None:
        await delete_owned_media(
            self.media_attachment_resolver, media_ids, EntityType.pages, page.id
        )

    async def delete_page(self, infra: Infra, slug: str, user: tuple[dict, dict]) -> None:
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            page = await repo.get_by_slug(slug)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            is_page_admin = await repo.is_admin(page.id, user[0]["sub"])
            await PagePolicy(user=user, is_page_admin=is_page_admin).check_permission(
                action=ResourceAction.DELETE, page=page
            )
            media_objects: List[Media] = await repo.list_media(page_ids=[page.id])
            if not await repo.delete_page(page):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
        await self.media_attachment_resolver.delete_many(media_objects)
        await repo.delete_from_search(infra.meilisearch_client, page.id)

    async def reassign_owner(
        self, infra: Infra, slug: str, new_owner_sub: str, user: tuple[dict, dict]
    ) -> schemas.PageResponse:
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            page = await repo.get_by_slug(slug)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            is_page_admin = await repo.is_admin(page.id, user[0]["sub"])
            await PagePolicy(user=user, is_page_admin=is_page_admin).check_manage_admins(page)
            target_user = await repo.get_user_by_sub(new_owner_sub)
            if target_user is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Target user not found"
                )
            # An owner cannot also be a page admin — drop the row if present.
            if new_owner_sub != user[0]["sub"] and await repo.is_admin(page.id, new_owner_sub):
                await repo.remove_admin(page.id, new_owner_sub)
            # The outgoing owner keeps the editor rather than being cut off from
            # the page they built. Idempotent if they were already an admin.
            if page.owner and page.owner != new_owner_sub:
                await repo.promote_to_admin(page.id, page.owner)
            page.owner = new_owner_sub
        await repo.upsert_search(infra.meilisearch_client, page)
        return await self._build_page_response(page, infra, user)

    async def list_browsable_pages(
        self,
        infra: Infra,
        user: tuple[dict, dict],
        *,
        page: int,
        size: int,
        keyword: str | None,
        has_content: bool = False,
        sort: PageSort | None = None,
        order: Literal["asc", "desc"] = "desc",
    ) -> schemas.ListPage:
        """The public directory behind `/pages`."""
        return await self._list_pages(
            infra=infra,
            user=user,
            page=page,
            size=size,
            keyword=keyword,
            scope="browsable",
            sort=sort,
            order=order,
            has_content=has_content,
        )

    async def list_my_pages(
        self,
        infra: Infra,
        user: tuple[dict, dict],
        *,
        page: int,
        size: int,
        keyword: str | None,
        role: PageRole | None = None,
        visibility: list[PageVisibility] | None = None,
        sort: PageSort | None = None,
        order: Literal["asc", "desc"] = "desc",
        has_content: bool = False,
    ) -> schemas.ListPage:
        """The pages the caller runs (owned or co-administered)."""
        return await self._list_pages(
            infra=infra,
            user=user,
            page=page,
            size=size,
            keyword=keyword,
            scope="mine",
            role=role,
            visibility=visibility,
            sort=sort,
            order=order,
            has_content=has_content,
        )

    async def _list_pages(
        self,
        infra: Infra,
        user: tuple[dict, dict],
        *,
        page: int,
        size: int,
        keyword: str | None,
        scope: Literal["browsable", "mine"],
        role: PageRole | None = None,
        visibility: list[PageVisibility] | None = None,
        sort: PageSort | None = None,
        order: Literal["asc", "desc"] = "desc",
        has_content: bool = False,
    ) -> schemas.ListPage:
        """Shared plumbing for the two lists: they page, resolve media and
        build permissions identically, and differ only in the WHERE.

        `role` / `visibility` / `sort` reach the repository and are only
        meaningful on `mine` (`sort` also applies to the directory); the directory
        has no relationship to filter by.

        No `PagePolicy` check here: this is a list, so there is no single page
        to check, and asking anyway dereferenced a `None` page. The WHERE is
        narrowed by `tiers_open_to`, and every row it returns is then put to
        `visible_to`, the same predicate a read by slug asks. The WHERE is
        built from that predicate, so it should drop nothing; the second
        question is what makes the predicate, not the query, the enforcement.
        """
        guest = is_guest(user)
        if scope == "mine" and guest:
            # `/pages/mine` is about the caller's own pages, and a guest has
            # none. Reachable only by a hand-written URL, since the UI shows
            # the table to signed-in users only.
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in to see your pages"
            )

        admin_page_ids: set[int] = set()
        votes_by_page: dict[int, Literal[-1, 1]] = {}
        saved_ids: set[int] = set()

        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            if not guest:
                admin_page_ids = await repo.admin_page_ids(user[0]["sub"])
            pages, count, keyword_no_results = await repo.list_pages(
                page=page,
                size=size,
                viewer_sub=None if guest else user[0]["sub"],
                tiers=tiers_open_to(user),
                scope=scope,
                keyword=keyword,
                meilisearch_client=infra.meilisearch_client,
                role=role,
                visibility=visibility,
                sort=sort,
                order=order,
                has_content=has_content,
            )
            pages = [
                p
                for p in pages
                if visible_to(
                    user,
                    page_visibility(p, user[0]["sub"], is_page_admin=p.id in admin_page_ids),
                )
            ]
            page_ids = [p.id for p in pages]
            media_objs: List[Media] = (
                await repo.list_media(
                    page_ids=page_ids,
                    media_formats=[MediaFormat.profile, MediaFormat.banner],
                )
                if page_ids
                else []
            )
            if not guest and page_ids:
                viewer_sub = user[0]["sub"]
                votes_by_page = await repo.get_viewer_votes(page_ids, viewer_sub)
                saved_ids = await repo.get_viewer_saved_ids(page_ids, viewer_sub)

        if keyword_no_results:
            return schemas.ListPage(
                items=[],
                total_pages=1,
                total=0,
                page=page,
                size=size,
                has_next=False,
            )

        return await self._build_list_response(
            pages=pages,
            count=count,
            page=page,
            size=size,
            user=user,
            admin_page_ids=admin_page_ids,
            media_objs=media_objs,
            votes_by_page=votes_by_page,
            saved_ids=saved_ids,
        )

    async def list_saved_pages(
        self,
        infra: Infra,
        user: tuple[dict, dict],
        *,
        page: int,
        size: int,
        keyword: str | None = None,
        visibility: list[PageVisibility] | None = None,
        sort: SavedPageSort | None = None,
    ) -> schemas.ListPage:
        """Pages bookmarked by the caller that remain visible to them (ADR 0011)."""
        viewer_sub = user[0]["sub"]
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            admin_page_ids = await repo.admin_page_ids(viewer_sub)
            pages, count = await repo.list_saved_pages(
                page=page,
                size=size,
                viewer_sub=viewer_sub,
                tiers=tiers_open_to(user),
                keyword=keyword,
                visibility=visibility,
                sort=sort,
            )
            pages = [
                p
                for p in pages
                if visible_to(
                    user,
                    page_visibility(p, viewer_sub, is_page_admin=p.id in admin_page_ids),
                )
            ]
            page_ids = [p.id for p in pages]
            media_objs: List[Media] = (
                await repo.list_media(
                    page_ids=page_ids,
                    media_formats=[MediaFormat.profile, MediaFormat.banner],
                )
                if page_ids
                else []
            )
            votes_by_page = await repo.get_viewer_votes(page_ids, viewer_sub) if page_ids else {}

        return await self._build_list_response(
            pages=pages,
            count=count,
            page=page,
            size=size,
            user=user,
            admin_page_ids=admin_page_ids,
            media_objs=media_objs,
            votes_by_page=votes_by_page,
            saved_ids={p.id for p in pages},
        )

    async def _build_list_response(
        self,
        *,
        pages: List[Page],
        count: int,
        page: int,
        size: int,
        user: tuple[dict, dict],
        admin_page_ids: set[int],
        media_objs: List[Media],
        votes_by_page: dict[int, Literal[-1, 1]],
        saved_ids: set[int],
    ) -> schemas.ListPage:
        media_results: List[
            List[MediaResponse]
        ] = await self.media_attachment_resolver.map_to_resources(
            media_objects=media_objs, resources=pages
        )

        page_responses: List[schemas.PageResponse] = [
            response_builder.build_schema(
                schemas.PageResponse,
                schemas.PageResponse.model_validate(p),
                media=media,
                permissions=get_page_permissions(p, user, admin_page_ids=admin_page_ids),
                my_vote=votes_by_page.get(p.id, 0),
                is_saved=p.id in saved_ids,
            )
            for p, media in zip(pages, media_results)
        ]

        total_pages: int = response_builder.calculate_pages(count=count, size=size)
        return schemas.ListPage(
            items=page_responses,
            total_pages=total_pages,
            total=count,
            page=page,
            size=size,
            has_next=page < total_pages,
        )

    async def vote_page(
        self, slug: str, value: Literal[-1, 0, 1], user: tuple[dict, dict]
    ) -> schemas.PageVoteResponse:
        viewer_sub = user[0]["sub"]
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            page = await repo.get_by_slug(slug)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            is_page_admin = await repo.is_admin(page.id, viewer_sub)
            PagePolicy(user=user, is_page_admin=is_page_admin).check_visible(page)
            vote_score, my_vote = await repo.set_vote(page.id, viewer_sub, value)
        return schemas.PageVoteResponse(vote_score=vote_score, my_vote=my_vote)

    async def save_page(self, slug: str, user: tuple[dict, dict]) -> schemas.PageSaveResponse:
        viewer_sub = user[0]["sub"]
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            page = await repo.get_by_slug(slug)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            is_page_admin = await repo.is_admin(page.id, viewer_sub)
            PagePolicy(user=user, is_page_admin=is_page_admin).check_visible(page)
            await repo.save_page(page.id, viewer_sub)
        return schemas.PageSaveResponse(is_saved=True)

    async def unsave_page(self, slug: str, user: tuple[dict, dict]) -> schemas.PageSaveResponse:
        viewer_sub = user[0]["sub"]
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            page = await repo.get_by_slug(slug)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            is_page_admin = await repo.is_admin(page.id, viewer_sub)
            PagePolicy(user=user, is_page_admin=is_page_admin).check_visible(page)
            await repo.unsave_page(page.id, viewer_sub)
        return schemas.PageSaveResponse(is_saved=False)

    async def list_page_templates(self) -> schemas.ListPageTemplates:
        async with self.uow:
            templates = await self.uow.get_repo(PageRepository).list_active_templates()
        return schemas.ListPageTemplates(
            items=[schemas.PageTemplateListItem.model_validate(tpl) for tpl in templates]
        )

    async def get_page_template(self, slug: str) -> schemas.PageTemplateResponse:
        async with self.uow:
            template = await self.uow.get_repo(PageRepository).get_active_template_by_slug(slug)
        if template is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")
        return schemas.PageTemplateResponse.model_validate(template)

    async def get_page_response(
        self, infra: Infra, slug: str, user: tuple[dict, dict]
    ) -> schemas.PageResponse:
        page = await self.get_readable_page(slug, user)
        return await self._build_page_response(page, infra, user)

    async def get_readable_page(self, slug: str, user: tuple[dict, dict]) -> Page:
        page, policy = await self._load_page_and_policy(slug, user)
        await policy.check_permission(action=ResourceAction.READ, page=page)
        return page

    @staticmethod
    def _to_admin_responses(admins: List[PageAdmin]) -> List[schemas.AdminResponse]:
        return [
            schemas.AdminResponse(
                sub=admin.user_sub,
                name=admin.user.name,
                surname=admin.user.surname,
                picture=admin.user.picture,
                created_at=admin.created_at,
            )
            for admin in admins
        ]

    async def _build_page_response(
        self, page: Page, infra: Infra, user: tuple[dict, dict]
    ) -> schemas.PageResponse:
        guest = is_guest(user)
        user_is_admin = False
        my_vote: Literal[-1, 0, 1] = 0
        is_saved = False
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            page = await repo.get_by_id(page.id)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            await repo.load_relations(page, ["owner_user"])
            if not guest:
                viewer_sub = user[0]["sub"]
                user_is_admin = await repo.is_admin(page.id, viewer_sub)
                votes = await repo.get_viewer_votes([page.id], viewer_sub)
                saved = await repo.get_viewer_saved_ids([page.id], viewer_sub)
                my_vote = votes.get(page.id, 0)
                is_saved = page.id in saved
            media_objs: List[Media] = await repo.list_media(
                page_ids=[page.id],
                media_formats=[MediaFormat.profile, MediaFormat.banner],
            )
        media_results: List[
            List[MediaResponse]
        ] = await self.media_attachment_resolver.map_to_resources(
            media_objects=media_objs, resources=[page]
        )

        admin_page_ids = {page.id} if user_is_admin else set()

        return response_builder.build_schema(
            schemas.PageResponse,
            schemas.PageResponse.model_validate(page),
            owner_user=(
                ShortUserResponse.model_validate(page.owner_user) if page.owner_user else None
            ),
            media=media_results[0] if media_results else [],
            permissions=get_page_permissions(page, user, admin_page_ids=admin_page_ids),
            my_vote=my_vote,
            is_saved=is_saved,
        )

    @staticmethod
    def _hash_token(raw_token: str) -> str:
        return hashlib.sha256(raw_token.encode()).hexdigest()

    async def _issue_admin_link(
        self, infra: Infra, page: Page, user: tuple[dict, dict]
    ) -> schemas.AdminLinkResponse:
        """
        Revoke any active link and create a fresh one, returning its URL.
        """
        raw_token = secrets.token_urlsafe(32)
        token_hash = self._hash_token(raw_token)
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            active = await repo.get_active_admin_link(page.id)
            if active is not None:
                await repo.revoke_admin_link(active)
            await repo.create_admin_link(page.id, token_hash, user[0]["sub"])
        return schemas.AdminLinkResponse(url=self._build_admin_link_url(infra, page, raw_token))

    async def view_admin_link(
        self, infra: Infra, slug: str, user: tuple[dict, dict]
    ) -> schemas.AdminLinkResponse:
        page, policy = await self._load_page_and_policy(slug, user)
        await policy.check_admin_link(page)
        # If a link were already active we could only show its hash back, not the
        # raw shareable token — so viewing lazily issues a fresh link either way.
        return await self._issue_admin_link(infra, page, user)

    async def rotate_admin_link(
        self, infra: Infra, slug: str, user: tuple[dict, dict]
    ) -> schemas.AdminLinkResponse:
        page, policy = await self._load_page_and_policy(slug, user)
        await policy.check_admin_link(page)
        return await self._issue_admin_link(infra, page, user)

    async def accept_admin_link(
        self, infra: Infra, token: str, user: tuple[dict, dict]
    ) -> schemas.AdminLinkAcceptResponse:
        token_hash = self._hash_token(token)
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            link = await repo.get_admin_link_by_token_hash(token_hash)
            if link is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Invite link not found"
                )
            if link.revoked_at is not None:
                raise HTTPException(
                    status_code=status.HTTP_410_GONE, detail="Invite link has been revoked"
                )
            page = await repo.get_by_id(link.page_id)
            if page is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
            user_sub = user[0]["sub"]
            if page.owner == user_sub:
                return schemas.AdminLinkAcceptResponse(status="already_owner")
            if await repo.is_admin(link.page_id, user_sub):
                return schemas.AdminLinkAcceptResponse(status="already_admin")
            await repo.add_admin(link.page_id, user_sub)
        return schemas.AdminLinkAcceptResponse(status="granted")

    async def list_admins(
        self,
        slug: str,
        user: tuple[dict, dict],
        *,
        page: int,
        size: int,
        exclude_sub: str | None = None,
        sort: PageAdminSort | None = None,
        order: Literal["asc", "desc"] = "desc",
    ) -> schemas.ListPageAdmins:
        page_obj, policy = await self._load_page_and_policy(slug, user)
        # can_edit, not READ: READ is visibility, and visibility is granted to
        # every signed-in user, so gating the admin list on it lets anyone
        # enumerate any page's team.
        await policy.check_permission(action=ResourceAction.UPDATE, page=page_obj)
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            admins, count = await repo.list_admins_page(
                page_obj.id,
                page=page,
                size=size,
                exclude_sub=exclude_sub,
                sort=sort,
                order=order,
            )
        return schemas.ListPageAdmins(
            items=self._to_admin_responses(admins),
            total=count,
            page=page,
            size=size,
            total_pages=response_builder.calculate_pages(count, size),
            has_next=page * size < count,
        )

    async def remove_admin(
        self, infra: Infra, slug: str, user_sub: str, user: tuple[dict, dict]
    ) -> schemas.PageResponse:
        page, policy = await self._load_page_and_policy(slug, user)
        await policy.check_manage_admins(page)

        if user_sub == user[0]["sub"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Use the leave action to remove yourself",
            )
        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            if not await repo.remove_admin(page.id, user_sub):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Admin not found")
        return await self._build_page_response(page, infra, user)

    async def leave_admin(
        self, infra: Infra, slug: str, user: tuple[dict, dict]
    ) -> schemas.PageResponse:
        page, policy = await self._load_page_and_policy(slug, user)
        await policy.check_self_leave(page)

        async with self.uow:
            repo = self.uow.get_repo(PageRepository)
            await repo.remove_admin(page.id, user[0]["sub"])
        return await self._build_page_response(page, infra, user)
