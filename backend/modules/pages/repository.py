from collections.abc import Collection
from typing import List, Literal, Tuple

from httpx import AsyncClient
from sqlalchemy import and_, case, delete, func, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, selectinload

from backend.common.datetime_utils import utc_now
from backend.common.utils import meilisearch
from backend.modules.auth.models import User
from backend.modules.media.models import EntityType, Media, MediaFormat
from backend.modules.pages.constants import PageAdminSort, PageRole, PageSort, SavedPageSort
from backend.modules.pages.models.page import (
    Page,
    PageAdmin,
    PageAdminLink,
    PageSave,
    PageVisibility,
    PageVote,
)
from backend.modules.pages.models.page_template import PageTemplate
from backend.modules.pages.search_indexes import PAGES_INDEX
from backend.modules.shared.visibility import ALL_TIERS

# Sort columns are whitelisted, never interpolated into an `order_by` from a
# caller-supplied string. The keys are the `PageSort` members, so the value
# FastAPI already accepted and the column we order by cannot drift apart.
_PAGE_SORT_COLUMNS: dict[PageSort, InstrumentedAttribute] = {
    PageSort.name: Page.name,
    PageSort.created_at: Page.created_at,
    PageSort.updated_at: Page.updated_at,
    PageSort.vote_score: Page.vote_score,
    PageSort.visibility: Page.visibility,
}

# `visibility` is a Postgres enum, and `ORDER BY` on an enum sorts by
# *declaration* order — `private, internal, public` in
# `models/page.py:23-` — not alphabetically. Ascending is therefore
# narrowest -> broadest, which is a useful ladder: the most locked-down pages
# first. Do not "fix" this into `public` first; if a public-first ladder is
# ever wanted, reverse it explicitly and say why in the UI.
_ADMIN_SORT_COLUMNS: dict[PageAdminSort, InstrumentedAttribute] = {
    PageAdminSort.name: User.name,
    PageAdminSort.created_at: PageAdmin.created_at,
}


class PageRepository:
    def __init__(self, db_session: AsyncSession):
        self.db_session = db_session

    async def add_page(self, page_data) -> Page:
        page = Page(**page_data.model_dump())
        self.db_session.add(page)
        await self.db_session.flush()
        stmt = select(Page).where(Page.id == page.id).options(selectinload(Page.owner_user))
        result = await self.db_session.execute(stmt)
        return result.scalars().one()

    async def update_page(
        self, page: Page, new_data, base_revision: int | None = None
    ) -> Page | None:
        """Write `new_data` and bump `revision`, in one UPDATE.

        With a `base_revision` the UPDATE is conditional on it, so two writers
        that read the same revision cannot both win. Returns None when no row
        matched: the page moved on (or was deleted) since the caller read it.
        """
        values = {
            field: value
            for field, value in new_data.model_dump(
                exclude_unset=True, exclude={"media_ids_to_delete", "base_revision"}
            ).items()
            if hasattr(Page, field) and field not in {"id", "revision"}
        }
        stmt = (
            update(Page)
            .where(Page.id == page.id)
            .values(**values, revision=Page.revision + 1, updated_at=utc_now())
            .returning(Page.id)
            .execution_options(synchronize_session=False)
        )
        if base_revision is not None:
            stmt = stmt.where(Page.revision == base_revision)
        if (await self.db_session.execute(stmt)).first() is None:
            return None
        return await self._reload(page.id)

    async def get_revision(self, page_id: int) -> int | None:
        """The page's committed-so-far revision, bypassing any stale loaded copy."""
        result = await self.db_session.execute(select(Page.revision).where(Page.id == page_id))
        return result.scalar_one_or_none()

    async def _reload(self, page_id: int) -> Page:
        # `populate_existing`: the Page instance is already in the session
        # identity map with pre-UPDATE values, which a plain select would keep.
        stmt = (
            select(Page)
            .where(Page.id == page_id)
            .options(selectinload(Page.owner_user))
            .execution_options(populate_existing=True)
        )
        result = await self.db_session.execute(stmt)
        return result.scalars().one()

    async def delete_page(self, page: Page) -> bool:
        try:
            await self.db_session.delete(page)
            return True
        except Exception:
            return False

    async def delete_media(self, media_objects: List[Media]) -> bool:
        try:
            for media in media_objects:
                await self.db_session.delete(media)
            return True
        except Exception:
            return False

    @staticmethod
    async def upsert_search(meilisearch_client: AsyncClient, page: Page) -> None:
        await PAGES_INDEX.upsert(meilisearch_client, page)

    @staticmethod
    async def delete_from_search(meilisearch_client: AsyncClient, page_id: int) -> None:
        await PAGES_INDEX.delete(meilisearch_client, page_id)

    async def list_media(
        self,
        page_ids: List[int],
        media_formats: List[MediaFormat] | None = None,
    ) -> List[Media]:
        filters = [
            Media.entity_id.in_(page_ids),
            Media.entity_type == EntityType.pages,
        ]
        if media_formats:
            filters.append(Media.media_format.in_(media_formats))
        stmt = select(Media).where(*filters)
        result = await self.db_session.execute(stmt)
        return list(result.scalars().all())

    async def count_page_images(self, page_id: int) -> int:
        """Content images already attached to a page, for the per-page cap."""
        stmt = (
            select(func.count())
            .select_from(Media)
            .where(
                Media.entity_type == EntityType.pages,
                Media.entity_id == page_id,
                Media.media_format == MediaFormat.carousel,
            )
        )
        result = await self.db_session.execute(stmt)
        return result.scalar() or 0

    async def count_owned_pages(self, user_sub: str) -> int:
        stmt = select(func.count()).select_from(Page).where(Page.owner == user_sub)
        result = await self.db_session.execute(stmt)
        return result.scalar() or 0

    @classmethod
    def _list_conditions(
        cls,
        *,
        viewer_sub: str | None,
        tiers: Collection[PageVisibility],
        scope: Literal["browsable", "mine"],
        role: PageRole | None = None,
        visibility: list[PageVisibility] | None = None,
        has_content: bool = False,
    ) -> list:
        """The whole WHERE of `list_pages`, as one method so the tests can call
        the real thing instead of restating it.

        They used to reimplement these lines, which meant the test file encoded
        the *intended* query while the repository ran the *actual* one and
        nothing checked the two agreed. One caller, one source of truth.

        The two scopes are not variations on one question, and the difference
        shows up here as the absence of a concept rather than a new one:

        - `browsable` is a visibility question about pages the caller does not
          run. It has no relationship filter: it is the `tiers` this viewer
          reads without running the page, which the caller takes from
          `shared.visibility.tiers_open_to` so the directory and a read by slug
          ask one predicate. A site admin reads every tier.
        - `mine` is "pages I run" — you own it, or you administer it — at every
          visibility. `private` belongs here and only here, because this is
          where you manage your pages.

        `role` and `visibility` narrow `mine` and are deliberately **not** a
        substitute for its visibility rule. The filter is an AND on top of the
        two relationships, never folded into the `or_()`: `?role=admin&
        visibility=private` is an intersection of "pages I administer" with
        "private", and a filter that could only narrow what the scope already
        allows cannot make the scope wider.

        ### `role=admin` means administered by me AND NOT owned by me

        This clause is the whole reason this docstring exists. Without it, a
        page you own *and* administer comes back under both `role=owner` and
        `role=admin` and the same row appears twice in the user's table, once
        under each filter. `b176a18` deleted the `role` filter entirely rather
        than fix that, and the reasoning it recorded is still the reasoning
        behind keeping this clause: the `role` filter is not the problem, the
        *overlap* is. Do not drop `is_distinct_from` to "simplify" it.

        `is_distinct_from`, not `!=`: `pages.owner` is nullable (`ON DELETE SET
        NULL`), and `owner != me` is NULL — therefore false — for a page whose
        owner has been removed, which would hide a page you genuinely
        administer. `IS DISTINCT FROM` treats NULL as "not you", which is what
        "NOT owned by me" means.

        ### Why these two scopes stopped overlapping

        An earlier version gave `mine` a visibility OR that contained
        `owner = me`, so the `role=admin` query compiled to `(visible OR
        administered-by-me)` and `visible` already meant "or owned by me" —
        every owned page came back under both tabs. That is the same leak as
        above, reached by a different route, and it is why the ownership
        alternative lives inside the `or_()` and the filters live outside it.
        Deriving `owner_sub` was the same mistake one step earlier: a
        visibility alternative smuggled into a relationship query.
        """
        if scope == "mine":
            administered = select(PageAdmin.page_id).where(PageAdmin.user_sub == viewer_sub)
            conditions = [or_(Page.owner == viewer_sub, Page.id.in_(administered))]
            if role == PageRole.owner:
                conditions.append(Page.owner == viewer_sub)
            elif role == PageRole.admin:
                conditions.extend(
                    [Page.id.in_(administered), Page.owner.is_distinct_from(viewer_sub)]
                )
            if visibility:
                conditions.append(Page.visibility.in_(visibility))
            if has_content:
                conditions.append(
                    and_(
                        func.jsonb_typeof(Page.page_content["content"]) == "array",
                        func.jsonb_array_length(Page.page_content["content"]) > 0,
                    )
                )
            return conditions
        # `browsable` ignores `role` and `visibility`: it is chosen by
        # visibility alone, and the directory has no relationship filter to
        # narrow. Only `/pages/mine` exposes those params, so this is
        # unreachable rather than a silent ignore — see the docstring.
        conditions = (
            []
            if ALL_TIERS <= set(tiers)
            else [Page.visibility.in_(sorted(tiers, key=list(PageVisibility).index))]
        )
        if has_content:
            conditions.append(
                and_(
                    func.jsonb_typeof(Page.page_content["content"]) == "array",
                    func.jsonb_array_length(Page.page_content["content"]) > 0,
                )
            )
        return conditions

    @classmethod
    def _page_order_clauses(
        cls,
        *,
        viewer_sub: str | None,
        scope: Literal["browsable", "mine"],
        sort: PageSort | None,
        order: Literal["asc", "desc"],
    ) -> list:
        """The whole ORDER BY of `list_pages`, for the same reason
        `_list_conditions` exists: the tests call this rather than restating
        it, so they cannot pass while the repository sorts something else.

        Default order, documented per list (a product decision, not an accident
        of history):

        - `browsable` (the directory): most voted, then most recently updated.
        - `mine`: recently updated (`updated_at desc, id`).

        An explicit `sort` replaces the default entirely. Every order ends in
        `Page.id` so OFFSET pagination is stable. The keyword path never reaches
        here: Meilisearch ranks by relevance ("Best match") and ignores `sort`.
        """
        if sort is None:
            if scope == "browsable":
                return [
                    Page.vote_score.desc(),
                    Page.updated_at.desc(),
                    Page.created_at.desc(),
                    Page.name.asc(),
                    Page.slug.asc(),
                ]
            return [Page.updated_at.desc(), Page.id.asc()]
        # `Page.id` is the tiebreaker for the same reason `PageAdmin.user_sub`
        # is one in `list_admins_page`: OFFSET pagination over a
        # non-deterministic order drops and repeats rows across page
        # boundaries, and `name` repeats.
        column = _PAGE_SORT_COLUMNS[sort]
        return [column.asc() if order == "asc" else column.desc(), Page.id.asc()]

    @classmethod
    def _admin_order_clauses(
        cls, *, sort: PageAdminSort | None, order: Literal["asc", "desc"]
    ) -> list:
        """The whole ORDER BY of `list_admins_page`.

        `PageAdmin.user_sub` is the last clause whichever key is asked for, and
        it is not a nicety: `created_at` is set in Python at insert time, so
        rows promoted in the same transaction share it, and OFFSET pagination
        over a non-deterministic order silently drops and repeats rows across
        page boundaries. The `name` sort repeats for the same reason.

        `name` lives on `users`, so this list joins there — unconditionally,
        because it is one indexed lookup on a table we load rows from anyway
        and a second code path for "the sort needs a join" is not worth it.
        """
        if sort is None:
            return [PageAdmin.created_at.asc(), PageAdmin.user_sub.asc()]
        column = _ADMIN_SORT_COLUMNS[sort]
        return [column.asc() if order == "asc" else column.desc(), PageAdmin.user_sub.asc()]

    async def list_pages(
        self,
        *,
        page: int,
        size: int,
        viewer_sub: str | None,
        tiers: Collection[PageVisibility],
        scope: Literal["browsable", "mine"],
        keyword: str | None,
        meilisearch_client: AsyncClient,
        role: PageRole | None = None,
        visibility: list[PageVisibility] | None = None,
        sort: PageSort | None = None,
        order: Literal["asc", "desc"] = "desc",
        has_content: bool = False,
    ) -> Tuple[List[Page], int, bool]:
        meili_result = None
        keyword_no_results = False
        cleaned_keyword = keyword.strip() if keyword else None
        use_meilisearch = bool(cleaned_keyword) and scope == "browsable" and not has_content

        if use_meilisearch:
            meili_result = await meilisearch.get(
                client=meilisearch_client,
                storage_name=EntityType.pages.value,
                keyword=cleaned_keyword,
                page=page,
                size=size,
                filters=None,
            )
            page_ids = [item["id"] for item in meili_result.get("hits", [])]
            if not page_ids:
                estimated_hits = meili_result.get("estimatedTotalHits", 0) if meili_result else 0
                return [], estimated_hits, True

        conditions = self._list_conditions(
            viewer_sub=viewer_sub,
            tiers=tiers,
            scope=scope,
            role=role,
            visibility=visibility,
            has_content=has_content,
        )
        if use_meilisearch:
            conditions.append(Page.id.in_(page_ids))
        elif cleaned_keyword:
            needle = (
                "%"
                + cleaned_keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
                + "%"
            )
            conditions.append(
                or_(
                    Page.name.ilike(needle, escape="\\"),
                    Page.slug.ilike(needle, escape="\\"),
                    Page.description.ilike(needle, escape="\\"),
                )
            )

        base_stmt = select(Page).where(*conditions).options(selectinload(Page.owner_user))

        if use_meilisearch:
            order_clause = case(
                *[(Page.id == page_id, index) for index, page_id in enumerate(page_ids)],
                else_=len(page_ids),
            )
            stmt = base_stmt.order_by(order_clause)
            result = await self.db_session.execute(stmt)
            pages: List[Page] = list(result.scalars().all())
            count: int = meili_result.get("estimatedTotalHits", 0) if meili_result else 0
        else:
            page_num = max(1, page or 1)
            order_clauses = self._page_order_clauses(
                viewer_sub=viewer_sub, scope=scope, sort=sort, order=order
            )
            stmt = base_stmt.order_by(*order_clauses).offset((page_num - 1) * size).limit(size)
            result = await self.db_session.execute(stmt)
            pages = list(result.scalars().all())
            # The COUNT reuses the same conditions, so a filtered list's `total`
            # and `has_next` are already right. Do not add a second where-clause
            # and do not "fix" the count separately.
            count_stmt = select(func.count()).select_from(Page).where(*conditions)
            count_result = await self.db_session.execute(count_stmt)
            count = count_result.scalar() or 0

        return pages, count, keyword_no_results

    async def list_active_templates(self) -> List[PageTemplate]:
        stmt = (
            select(PageTemplate)
            .where(PageTemplate.is_active.is_(True))
            .order_by(PageTemplate.sort_order.asc(), PageTemplate.id.asc())
        )
        result = await self.db_session.execute(stmt)
        return list(result.scalars().all())

    async def get_active_template_by_slug(self, slug: str) -> PageTemplate | None:
        stmt = select(PageTemplate).where(
            PageTemplate.slug == slug,
            PageTemplate.is_active.is_(True),
        )
        result = await self.db_session.execute(stmt)
        return result.scalars().first()

    async def load_relations(self, page: Page, relations: list[str] | None = None) -> None:
        await self.db_session.refresh(page, relations or ["owner_user"])

    async def get_by_id(self, page_id: int) -> Page | None:
        stmt = select(Page).where(Page.id == page_id).options(selectinload(Page.owner_user))
        result = await self.db_session.execute(stmt)
        return result.scalars().first()

    async def get_by_slug(self, slug: str) -> Page | None:
        stmt = select(Page).where(Page.slug == slug).options(selectinload(Page.owner_user))
        result = await self.db_session.execute(stmt)
        return result.scalars().first()

    async def get_user_by_sub(self, sub: str) -> User | None:
        stmt = select(User).where(User.sub == sub)
        result = await self.db_session.execute(stmt)
        return result.scalars().first()

    async def list_admins_page(
        self,
        page_id: int,
        *,
        page: int,
        size: int,
        exclude_sub: str | None = None,
        sort: PageAdminSort | None = None,
        order: Literal["asc", "desc"] = "desc",
    ) -> Tuple[List[PageAdmin], int]:
        conditions = [PageAdmin.page_id == page_id]
        if exclude_sub is not None:
            conditions.append(PageAdmin.user_sub != exclude_sub)
        order_clauses = self._admin_order_clauses(sort=sort, order=order)
        stmt = (
            select(PageAdmin)
            .join(User, PageAdmin.user_sub == User.sub)
            .where(*conditions)
            .options(selectinload(PageAdmin.user))
            .order_by(*order_clauses)
            .offset((page - 1) * size)
            .limit(size)
        )
        result = await self.db_session.execute(stmt)
        admins = list(result.scalars().all())
        # Counted off the same conditions, so `exclude_sub` — and any future
        # filter — keeps `total` and `has_next` consistent with the rows. It
        # deliberately does not join `users`: nothing is ordered here.
        count_stmt = select(func.count()).select_from(PageAdmin).where(*conditions)
        count_result = await self.db_session.execute(count_stmt)
        return admins, count_result.scalar() or 0

    async def add_admin(self, page_id: int, user_sub: str) -> PageAdmin:
        admin = PageAdmin(page_id=page_id, user_sub=user_sub)
        self.db_session.add(admin)
        await self.db_session.flush()
        stmt = (
            select(PageAdmin)
            .where(
                PageAdmin.page_id == page_id,
                PageAdmin.user_sub == user_sub,
            )
            .options(selectinload(PageAdmin.user))
        )
        result = await self.db_session.execute(stmt)
        return result.scalars().one()

    async def promote_to_admin(self, page_id: int, user_sub: str) -> None:
        """Add an admin row, tolerating one that already exists.

        Used by ownership transfer, where the outgoing owner may already be an
        admin and the transfer must not blow up on the duplicate.
        """
        stmt = (
            insert(PageAdmin)
            .values(page_id=page_id, user_sub=user_sub, created_at=utc_now())
            .on_conflict_do_nothing(index_elements=["page_id", "user_sub"])
        )
        await self.db_session.execute(stmt)
        await self.db_session.flush()

    async def remove_admin(self, page_id: int, user_sub: str) -> bool:
        stmt = select(PageAdmin).where(
            PageAdmin.page_id == page_id,
            PageAdmin.user_sub == user_sub,
        )
        result = await self.db_session.execute(stmt)
        admin = result.scalars().first()
        if admin is None:
            return False
        await self.db_session.delete(admin)
        return True

    async def is_admin(self, page_id: int, user_sub: str) -> bool:
        stmt = select(PageAdmin).where(
            PageAdmin.page_id == page_id,
            PageAdmin.user_sub == user_sub,
        )
        result = await self.db_session.execute(stmt)
        return result.scalars().first() is not None

    async def admin_page_ids(self, user_sub: str) -> set[int]:
        stmt = select(PageAdmin.page_id).where(PageAdmin.user_sub == user_sub)
        result = await self.db_session.execute(stmt)
        return set(result.scalars().all())

    async def get_active_admin_link(self, page_id: int) -> PageAdminLink | None:
        stmt = select(PageAdminLink).where(
            PageAdminLink.page_id == page_id,
            PageAdminLink.revoked_at.is_(None),
        )
        result = await self.db_session.execute(stmt)
        return result.scalars().first()

    async def create_admin_link(
        self, page_id: int, token_hash: str, created_by_sub: str
    ) -> PageAdminLink:
        link = PageAdminLink(
            page_id=page_id,
            token_hash=token_hash,
            created_by_sub=created_by_sub,
        )
        self.db_session.add(link)
        await self.db_session.flush()
        return link

    async def revoke_admin_link(self, link: PageAdminLink) -> None:
        link.revoked_at = utc_now()
        await self.db_session.flush()

    async def get_admin_link_by_token_hash(self, token_hash: str) -> PageAdminLink | None:
        stmt = select(PageAdminLink).where(PageAdminLink.token_hash == token_hash)
        result = await self.db_session.execute(stmt)
        return result.scalars().first()

    @classmethod
    def _saved_conditions(
        cls,
        *,
        viewer_sub: str,
        tiers: Collection[PageVisibility],
        visibility: list[PageVisibility] | None = None,
    ) -> list:
        if ALL_TIERS <= set(tiers):
            conditions: list = []
        else:
            administered = select(PageAdmin.page_id).where(PageAdmin.user_sub == viewer_sub)
            conditions = [
                or_(
                    Page.visibility.in_(sorted(tiers, key=list(PageVisibility).index)),
                    Page.owner == viewer_sub,
                    Page.id.in_(administered),
                )
            ]
        if visibility:
            conditions.append(Page.visibility.in_(visibility))
        return conditions

    @classmethod
    def _saved_order_clauses(cls, sort: SavedPageSort | None) -> list:
        """Recently saved by default; `name` is A-Z. `Page.id` breaks ties."""
        if sort == SavedPageSort.name:
            return [Page.name.asc(), Page.id.asc()]
        return [PageSave.created_at.desc(), Page.id.desc()]

    async def list_saved_pages(
        self,
        *,
        page: int,
        size: int,
        viewer_sub: str,
        tiers: Collection[PageVisibility],
        keyword: str | None = None,
        visibility: list[PageVisibility] | None = None,
        sort: SavedPageSort | None = None,
    ) -> Tuple[List[Page], int]:
        conditions = self._saved_conditions(
            viewer_sub=viewer_sub, tiers=tiers, visibility=visibility
        )
        cleaned_keyword = keyword.strip() if keyword else None
        if cleaned_keyword:
            needle = (
                "%"
                + cleaned_keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
                + "%"
            )
            conditions.append(
                or_(
                    Page.name.ilike(needle, escape="\\"),
                    Page.slug.ilike(needle, escape="\\"),
                    Page.description.ilike(needle, escape="\\"),
                )
            )

        join_clause = and_(PageSave.page_id == Page.id, PageSave.user_sub == viewer_sub)
        page_num = max(1, page or 1)
        stmt = (
            select(Page)
            .join(PageSave, join_clause)
            .where(*conditions)
            .options(selectinload(Page.owner_user))
            .order_by(*self._saved_order_clauses(sort))
            .offset((page_num - 1) * size)
            .limit(size)
        )
        result = await self.db_session.execute(stmt)
        pages = list(result.scalars().all())

        count_stmt = (
            select(func.count()).select_from(Page).join(PageSave, join_clause).where(*conditions)
        )
        count_result = await self.db_session.execute(count_stmt)
        return pages, count_result.scalar() or 0

    async def get_viewer_votes(
        self, page_ids: List[int], user_sub: str
    ) -> dict[int, Literal[-1, 1]]:
        if not page_ids:
            return {}
        stmt = select(PageVote.page_id, PageVote.value).where(
            PageVote.user_sub == user_sub,
            PageVote.page_id.in_(page_ids),
        )
        result = await self.db_session.execute(stmt)
        return {
            page_id: 1 if value > 0 else -1 for page_id, value in result.all() if value in (-1, 1)
        }

    async def get_viewer_saved_ids(self, page_ids: List[int], user_sub: str) -> set[int]:
        if not page_ids:
            return set()
        stmt = select(PageSave.page_id).where(
            PageSave.user_sub == user_sub,
            PageSave.page_id.in_(page_ids),
        )
        result = await self.db_session.execute(stmt)
        return set(result.scalars().all())

    async def set_vote(
        self, page_id: int, user_sub: str, value: Literal[-1, 0, 1]
    ) -> tuple[int, Literal[-1, 0, 1]]:
        await self.db_session.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(:lock_key))"),
            {"lock_key": f"page_vote:{page_id}:{user_sub}"},
        )
        stmt = select(PageVote).where(
            PageVote.page_id == page_id,
            PageVote.user_sub == user_sub,
        )
        existing = (await self.db_session.execute(stmt)).scalars().first()
        old_value = existing.value if existing is not None else 0

        if value == 0:
            if existing is not None:
                await self.db_session.delete(existing)
        elif existing is not None:
            existing.value = value
            existing.updated_at = utc_now()
        else:
            self.db_session.add(PageVote(page_id=page_id, user_sub=user_sub, value=value))
        await self.db_session.flush()

        delta = value - old_value
        if delta != 0:
            # Raw SQL avoids ORM `onupdate=utc_now` bumping `pages.updated_at`
            # on votes, which would game the directory's recency tie-breaker.
            res = await self.db_session.execute(
                text(
                    "UPDATE pages SET vote_score = vote_score + :delta "
                    "WHERE id = :page_id RETURNING vote_score"
                ),
                {"delta": delta, "page_id": page_id},
            )
            new_score = res.scalar_one()
        else:
            res = await self.db_session.execute(select(Page.vote_score).where(Page.id == page_id))
            new_score = res.scalar_one()
        return int(new_score), value

    async def save_page(self, page_id: int, user_sub: str) -> None:
        stmt = (
            insert(PageSave)
            .values(page_id=page_id, user_sub=user_sub, created_at=utc_now())
            .on_conflict_do_nothing(index_elements=["page_id", "user_sub"])
        )
        await self.db_session.execute(stmt)
        await self.db_session.flush()

    async def unsave_page(self, page_id: int, user_sub: str) -> None:
        stmt = delete(PageSave).where(
            PageSave.page_id == page_id,
            PageSave.user_sub == user_sub,
        )
        await self.db_session.execute(stmt)
        await self.db_session.flush()
