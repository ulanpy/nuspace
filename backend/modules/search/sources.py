"""The indexes search reads, one per structured source, and the coarse filters pushed into them.

A source is one index: Pages, events, enrolled-course records,
grade reports, the registrar catalogue, profiles, and one per Telegram channel
(found in Meilisearch, see `channel_source`).

The coarse filters are an optimisation, never the enforcement: they keep
Meilisearch from filling a page of hits with Sources the predicate will drop
(underfill). The predicate (`records.admits`) decides. A coarse filter must
therefore never exclude a Source the predicate admits, which is why a viewer's
own non-public Pages and events ride along by id.
"""

import json
from collections.abc import Collection
from dataclasses import dataclass, field

from backend.modules.events.models import EventStatus
from backend.modules.pages.models import PageVisibility
from backend.modules.search.schemas import SearchKind

# Statuses every viewer reads; anything else only its creator and site admins.
OPEN_EVENT_STATUSES = frozenset({EventStatus.approved, EventStatus.cancelled})


@dataclass(frozen=True)
class SourceIndex:
    """One searchable source: its index, the kind it shows as, and what to crop."""

    name: str  # the result id's prefix: `page:12`
    kind: SearchKind
    uid: str
    # The indexed text a snippet is cropped from. None: the snippet comes from
    # the record.
    crop_attribute: str | None = None


PAGES = SourceIndex("page", SearchKind.page, "pages", crop_attribute="content_text")
EVENTS = SourceIndex("event", SearchKind.event, "events", crop_attribute="description")
COURSES = SourceIndex("course", SearchKind.course, "courses")
GRADE_REPORTS = SourceIndex("grade_report", SearchKind.course, "grade_reports")
CATALOGUE = SourceIndex("catalogue", SearchKind.course, "course_schedule_catalog")
COURSE_INFO = SourceIndex("course_info", SearchKind.course, "course_info", "description")
COURSE_INFO_CHUNKS = SourceIndex(
    "course_info_chunk", SearchKind.course, "course_info_chunks", "body"
)
PROFILES = SourceIndex("profile", SearchKind.profile, "users", crop_attribute="bio")


CHANNEL_PREFIX = "telegram_"


def channel_index_uid(channel: str) -> str:
    return f"{CHANNEL_PREFIX}{channel}"


def channel_source(channel: str) -> SourceIndex:
    """One Telegram channel's messages. Its name is its index uid: `telegram_<channel>:123`."""
    uid = channel_index_uid(channel)
    return SourceIndex(uid, SearchKind.message, uid, crop_attribute="text")


def source_key(source: SourceIndex, primary_key: int | str) -> str:
    """A Source's id in results, unique across sources: `page:12`, `catalogue:825-ANT-101`."""
    return f"{source.name}:{primary_key}"


# Order breaks ties between equal ranking scores.
SOURCES: tuple[SourceIndex, ...] = (
    PAGES,
    EVENTS,
    COURSES,
    GRADE_REPORTS,
    CATALOGUE,
    PROFILES,
)


COURSE_INFO_SOURCES = (PAGES, EVENTS, COURSE_INFO, PROFILES)
SOURCES_BY_NAME = {source.name: source for source in (*SOURCES, COURSE_INFO, COURSE_INFO_CHUNKS)}

# The Sources embedded for dense retrieval (#441), by index uid. Messages and
# profiles are not.
EMBEDDED_SOURCES: tuple[SourceIndex, ...] = (
    PAGES,
    EVENTS,
    COURSES,
    GRADE_REPORTS,
    CATALOGUE,
    COURSE_INFO,
    COURSE_INFO_CHUNKS,
)
EMBEDDED_SOURCES_BY_UID = {source.uid: source for source in EMBEDDED_SOURCES}


def parse_source_key(key: str) -> tuple[SourceIndex, int | str]:
    """The inverse of `source_key`. Pages, events and courses have integer keys;
    the catalogue's and profiles' keys are strings (a registrar id, a Keycloak sub)."""
    name, _, primary_key = key.partition(":")
    if name.startswith(CHANNEL_PREFIX):
        return channel_source(name.removeprefix(CHANNEL_PREFIX)), int(primary_key)
    source = SOURCES_BY_NAME[name]
    return source, primary_key if source in (CATALOGUE, COURSE_INFO_CHUNKS, PROFILES) else int(
        primary_key
    )


@dataclass(frozen=True)
class Reach:
    """What a viewer may read, coarsely, as the filters pushed into Meilisearch.

    `page_tiers` / `event_statuses` of None mean every one (a site admin). The id
    sets are the viewer's own Sources outside those, which the predicate admits.
    """

    page_tiers: frozenset[PageVisibility] | None
    event_statuses: frozenset[EventStatus] | None
    managed_page_ids: Collection[int] = field(default_factory=frozenset)
    own_event_ids: Collection[int] = field(default_factory=frozenset)
    # `profile_tiers` is None for a site admin, as `page_tiers` is.
    profile_tiers: frozenset[PageVisibility] | None = frozenset()
    own_profile_sub: str | None = None


def _any_of(attribute: str, values: Collection[str], ids: Collection[int]) -> str:
    quoted = ", ".join(f'"{value}"' for value in sorted(values))
    clause = f"{attribute} IN [{quoted}]"
    if ids:
        clause += f" OR id IN [{', '.join(str(i) for i in sorted(ids))}]"
    return clause


def _profile_filter(reach: Reach) -> str:
    tiers = sorted(tier.value for tier in reach.profile_tiers)
    quoted = ", ".join(f'"{value}"' for value in tiers)
    clause = f"profile_visibility IN [{quoted}]"
    if reach.own_profile_sub:
        clause += f" OR sub = {json.dumps(reach.own_profile_sub)}"
    return clause


def coarse_filter(source: SourceIndex, reach: Reach) -> str | None:
    """The Meilisearch filter for `source`, or None to search it unfiltered."""
    if source is PROFILES and reach.profile_tiers is not None:
        return _profile_filter(reach)
    if source is PAGES and reach.page_tiers is not None:
        return _any_of(
            "visibility", [tier.value for tier in reach.page_tiers], reach.managed_page_ids
        )
    if source is EVENTS and reach.event_statuses is not None:
        return _any_of(
            "status", [status.value for status in reach.event_statuses], reach.own_event_ids
        )
    return None
