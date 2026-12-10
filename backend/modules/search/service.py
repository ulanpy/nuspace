"""Search across every structured source: retrieve, merge, predicate, slice.

1. **Retrieve.** One lexical list from Meilisearch (`retrieval`), with the coarse
   filters for this viewer pushed down (`sources.coarse_filter`). Every index
   is asked for its top `offset + limit`, so the pager is stateless: page two
   refetches pages one and two, re-merges and slices.
2. **Merge.** `fusion.fuse` over the lexical list and the dense one (#441, pgvector,
   `embeddings`), both over the structured sources.
3. **Predicate.** Each Source's record is read from its store and its gate
   decides (`records`). This is the enforcement; the coarse filters only
   limit underfill.
4. **Slice** `[offset, offset + limit)` of what survived.

Counts are Meilisearch's estimates, per kind, after the coarse filters and
before the predicate, so they are shown as "About N".

`search` is what the HTTP endpoint calls, and what the AI Overview (#445) is to
call to re-run the same search for the same viewer server-side.
"""

import asyncio
import logging
from collections import defaultdict
from collections.abc import Callable, Sequence
from urllib.parse import urlsplit

from backend.common.canonical import ExternalLocation
from backend.common.service_origin import Service
from backend.core.database.uow import UnitOfWork
from backend.modules.auth.dependencies import is_guest
from backend.modules.courses.models import CourseInfoChunk
from backend.modules.search import snippets
from backend.modules.search.course_sections import CourseSectionQuery, collapse_chunks, course_codes
from backend.modules.search.embeddings import EmbeddingIndex
from backend.modules.search.fusion import fuse
from backend.modules.search.records import (
    Principal,
    Record,
    catalogue_record,
    course_info_record,
    course_record,
    event_record,
    grade_report_record,
    message_record,
    page_record,
    profile_record,
)
from backend.modules.search.repository import SearchRepository
from backend.modules.search.retrieval import (
    MAX_TOTAL_HITS,
    Hit,
    IndexQuery,
    LexicalRetriever,
)
from backend.modules.search.schemas import (
    SearchKind,
    SearchResponse,
    SearchResult,
)
from backend.modules.search.search_agent import SEARCH_LIMIT, SearchQuery
from backend.modules.search.sources import (
    CATALOGUE,
    COURSE_INFO,
    COURSE_INFO_CHUNKS,
    COURSE_INFO_SOURCES,
    COURSES,
    EVENTS,
    GRADE_REPORTS,
    OPEN_EVENT_STATUSES,
    PAGES,
    PROFILES,
    SOURCES,
    Reach,
    SourceIndex,
    coarse_filter,
    parse_source_key,
    source_key,
)
from backend.modules.shared.visibility import is_site_admin, tiers_open_to

logger = logging.getLogger(__name__)

# Records are read in batches of at least this many candidates, best first,
# until a page's worth has passed the predicate.
MIN_BATCH = 20


class SearchService:
    def __init__(
        self,
        uow: UnitOfWork,
        retriever: LexicalRetriever,
        service_origin: Callable[[Service], str],
        embeddings: EmbeddingIndex | None = None,
        course_info_enabled: bool = False,
    ) -> None:
        self.uow = uow
        self.retriever = retriever
        self.embeddings = embeddings
        self.service_origin = service_origin
        self.sources = COURSE_INFO_SOURCES if course_info_enabled else SOURCES

    async def search_for_overview(self, viewer: Principal, item: SearchQuery) -> SearchResponse:
        """Give each parallel tool lookup its own session while keeping the viewer's access."""
        search = SearchService(
            UnitOfWork(self.uow.session_factory),
            self.retriever,
            self.service_origin,
            embeddings=self.embeddings,
            course_info_enabled=COURSE_INFO in self.sources,
        )
        return await search.search(viewer, query=item.query, kind=item.kind, limit=SEARCH_LIMIT)

    async def recheck_overview_sources(
        self, viewer: Principal, sources: list[SearchResult]
    ) -> list[SearchResult]:
        permission_sensitive = {SearchKind.page, SearchKind.event, SearchKind.profile}
        keys = [source.id for source in sources if source.kind in permission_sensitive]
        if not keys:
            return sources
        async with self.uow:
            repo = self.uow.get_repo(SearchRepository)
            admitted = await self._admit(repo, viewer, keys, {}, wanted=len(keys))
        accessible = {record.key for record, _ in admitted}
        return [
            source
            for source in sources
            if source.kind not in permission_sensitive or source.id in accessible
        ]

    async def search(
        self,
        viewer: Principal,
        *,
        query: str,
        kind: SearchKind | None = None,
        offset: int = 0,
        limit: int = 10,
    ) -> SearchResponse:
        query = query.strip()
        wanted = offset + limit
        window = min(wanted, MAX_TOTAL_HITS)

        sources: list[SourceIndex] = list(self.sources)
        selected = [source for source in sources if kind is None or source.kind == kind]
        admitted: list[tuple[Record, Hit | None]] = []
        totals: dict[str, int] = {}
        evidence: dict[str, CourseInfoChunk] = {}
        exact_course_key = None
        if query:
            async with self.uow:
                repo = self.uow.get_repo(SearchRepository)
                reach = await self._reach(repo, viewer)
                sources = [*self.sources, *await self.retriever.channel_sources()]
                selected = [source for source in sources if kind is None or source.kind == kind]
                sections = None
                matched_course_ids: set[int] = set()
                if COURSE_INFO in selected:
                    codes = course_codes(query)
                    if codes:
                        matched_course_ids = await repo.course_ids_by_code(codes)
                    sections = CourseSectionQuery.build(query, matched_course_ids)
                index_queries = [
                    IndexQuery(
                        source=source,
                        # The other kinds are asked only for their counts.
                        limit=window if source in selected else 0,
                        filter=coarse_filter(source, reach),
                        query=sections.course_query if sections and source == COURSE_INFO else None,
                    )
                    for source in sources
                ]
                with_chunks = bool(sections and sections.section_query)
                dense_sources = selected
                if sections and with_chunks:
                    index_queries.append(sections.index_query(window))
                    dense_sources = [*selected, COURSE_INFO_CHUNKS]
                dense_window = (
                    min(MAX_TOTAL_HITS, max(window * 3, MIN_BATCH)) if with_chunks else window
                )
                dense_task = asyncio.create_task(self._dense(query, dense_sources, dense_window))
                try:
                    lexical = await self.retriever.retrieve(query, index_queries)
                    dense_keys = await dense_task
                finally:
                    if not dense_task.done():
                        dense_task.cancel()
                        await asyncio.gather(dense_task, return_exceptions=True)
                totals = {
                    name: count
                    for name, count in lexical.estimated_totals.items()
                    if name != COURSE_INFO_CHUNKS.name
                }
                hits = {hit.key: hit for hit in lexical.hits if hit.source != COURSE_INFO_CHUNKS}
                lexical_keys = [hit.key for hit in lexical.hits]
                original_lexical = set(hits)
                if sections and with_chunks:
                    prefix = f"{COURSE_INFO_CHUNKS.name}:"
                    chunk_ids = {
                        key.removeprefix(prefix)
                        for key in (*lexical_keys, *dense_keys)
                        if key.startswith(prefix)
                    }
                    chunks = await repo.course_chunks(chunk_ids) if chunk_ids else {}
                    lexical_keys = collapse_chunks(
                        lexical_keys, chunks, evidence, course_id=sections.course_id
                    )
                    dense_keys = collapse_chunks(
                        dense_keys, chunks, evidence, course_id=sections.course_id
                    )[:window]
                if sections and sections.course_id is not None:
                    exact_course_key = source_key(COURSE_INFO, sections.course_id)
                ranked = fuse([lexical_keys, dense_keys])[:MAX_TOTAL_HITS]
                if matched_course_ids:
                    matches = [
                        source_key(COURSE_INFO, course_id)
                        for course_id in sorted(matched_course_ids)
                    ]
                    ranked = list(dict.fromkeys([*matches, *ranked]))[:MAX_TOTAL_HITS]
                # A course found by several chunks contributes one result to the estimate.
                for key in set(ranked) - original_lexical:
                    name = parse_source_key(key)[0].name
                    totals[name] = totals.get(name, 0) + 1
                if with_chunks:
                    totals[COURSE_INFO.name] = max(
                        totals.get(COURSE_INFO.name, 0),
                        lexical.estimated_totals.get(COURSE_INFO_CHUNKS.name, 0),
                    )
                admitted = await self._admit(repo, viewer, ranked, hits, wanted=wanted)

        kinds = {source.name: source.kind for source in sources}
        counts = {each: 0 for each in SearchKind}
        for name, total in totals.items():
            counts[kinds[name]] += total
        estimated_total = sum(counts[source_kind] for source_kind in {s.kind for s in selected})
        has_next = wanted < min(estimated_total, MAX_TOTAL_HITS)
        return SearchResponse(
            query=query,
            kind=kind,
            offset=offset,
            limit=limit,
            results=[
                self._result(record, hit, evidence.get(record.key), exact_course_key)
                for record, hit in admitted[offset:wanted]
            ],
            estimated_total=estimated_total,
            counts=counts,
            next_offset=wanted if has_next else None,
        )

    async def _dense(self, query: str, selected: Sequence[SourceIndex], limit: int) -> list[str]:
        """The dense list: embedded Sources of the selected kinds nearest the query.

        Dense retrieval is an addition: if the embedder is down, the search
        answers from the lexical list alone.
        """
        if self.embeddings is None:
            return []
        try:
            keys = await self.embeddings.nearest(query, limit)
        except Exception:
            logger.exception("Dense retrieval failed; searching lexically only")
            return []
        names = {source.name for source in selected}
        return [key for key in keys if key.partition(":")[0] in names]

    async def _reach(self, repo: SearchRepository, viewer: Principal) -> Reach:
        if is_site_admin(viewer):
            return Reach(page_tiers=None, event_statuses=None, profile_tiers=None)
        tiers = tiers_open_to(viewer)
        if is_guest(viewer):
            return Reach(page_tiers=tiers, event_statuses=OPEN_EVENT_STATUSES, profile_tiers=tiers)
        sub = viewer[0]["sub"]
        return Reach(
            page_tiers=tiers,
            event_statuses=OPEN_EVENT_STATUSES,
            managed_page_ids=await repo.managed_page_ids(sub, outside=tiers),
            own_event_ids=await repo.own_event_ids(sub, outside=OPEN_EVENT_STATUSES),
            profile_tiers=tiers,
            own_profile_sub=sub,
        )

    async def _admit(
        self,
        repo: SearchRepository,
        viewer: Principal,
        ranked: Sequence[str],
        hits: dict[str, Hit],
        *,
        wanted: int,
    ) -> list[tuple[Record, Hit | None]]:
        """The ranked Sources this viewer may see, best first, at least `wanted` if there are."""
        admitted: list[tuple[Record, Hit | None]] = []
        batch = max(wanted, MIN_BATCH)
        for start in range(0, len(ranked), batch):
            keys = ranked[start : start + batch]
            records = await self._records(repo, viewer, keys, hits)
            for key in keys:
                record = records.get(key)
                # No record: the row is gone and the index has not caught up.
                if record is not None and record.gate.admits(viewer):
                    admitted.append((record, hits.get(key)))
            if len(admitted) >= wanted:
                break
        return admitted

    async def _records(
        self, repo: SearchRepository, viewer: Principal, keys: Sequence[str], hits: dict[str, Hit]
    ) -> dict[str, Record]:
        wanted: dict[SourceIndex, list] = defaultdict(list)
        for key in keys:
            source, primary_key = parse_source_key(key)
            wanted[source].append(primary_key)

        found: list[Record] = []
        if ids := wanted.get(PAGES):
            sub = None if is_guest(viewer) else viewer[0]["sub"]
            administered = await repo.administered_among(sub, ids) if sub else set()
            found += [
                page_record(
                    page,
                    owner_name=_full_name(page.owner_user),
                    viewer_sub=sub,
                    viewer_is_admin=page.id in administered,
                )
                for page in await repo.pages(ids)
            ]
        if ids := wanted.get(EVENTS):
            found += [event_record(event) for event in await repo.events(ids)]
        if ids := wanted.get(COURSES):
            found += [course_record(row) for row in await repo.courses(ids)]
        if ids := wanted.get(GRADE_REPORTS):
            found += [grade_report_record(row) for row in await repo.grade_reports(ids)]
        if ids := wanted.get(COURSE_INFO):
            found += [course_info_record(row) for row in await repo.course_infos(ids)]
        if ids := wanted.get(PROFILES):
            found += [
                record
                for user in await repo.profiles(ids)
                if (record := profile_record(user)) is not None
            ]
        for source, primary_keys in wanted.items():
            if source.kind is SearchKind.message:
                found += [
                    message_record(source, hit.document)
                    for primary_key in primary_keys
                    if (hit := hits.get(source_key(source, primary_key)))
                ]
        # The catalogue lives only in Meilisearch: its hit is its record. A key
        # found only by dense retrieval has its document fetched by id.
        documents = {
            primary_key: hit.document
            for primary_key in wanted.get(CATALOGUE, [])
            if (hit := hits.get(source_key(CATALOGUE, primary_key)))
        }
        unfetched = [pk for pk in wanted.get(CATALOGUE, []) if pk not in documents]
        documents |= await self.retriever.documents(CATALOGUE, unfetched)
        found += [catalogue_record(document) for document in documents.values()]
        return {record.key: record for record in found}

    def _result(
        self,
        record: Record,
        hit: Hit | None,
        chunk: CourseInfoChunk | None,
        exact_course_key: str | None,
    ) -> SearchResult:
        location = record.location
        if isinstance(location, ExternalLocation):
            origin, url = location.origin, f"{location.origin}{location.path}"
        else:
            origin = self.service_origin(location.service)
            url = location.url(origin)
        result = SearchResult(
            id=record.key,
            kind=record.kind,
            title=record.title,
            url=url,
            host=urlsplit(origin).netloc,
            path=location.path.lstrip("/"),
            date=record.date,
            snippet=(hit.snippet if hit else None)
            or snippets.from_text(chunk.body if chunk else record.text),
            visibility=record.visibility,
            facts=list(record.facts),
        )
        if chunk:
            result._course_section = (chunk.section_title, chunk.body)
        result._exact_course = record.key == exact_course_key
        return result


def _full_name(user) -> str | None:
    if user is None:
        return None
    return " ".join(part for part in (user.name, user.surname) if part) or None
