"""A Source as search shows it, read from its own store, and who may see it.

Hits only say which Sources matched. What a result shows, and whether this
viewer may see it at all, come from the Source's record: Postgres for the
table-backed sources and the hit itself for public channel posts. Reading
Postgres for restricted sources guards against stale index documents.

Each record carries its `gate`, the read predicate for its kind:

- Pages: `visible_to`, the one Visibility predicate (ADR 0011).
- Events: approved or cancelled for everyone; any status for its creator and
  site admins, as `EventPolicy.check_read_one` reads one.
- Course Info and public Telegram posts: ungated.
"""

import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Protocol

from backend.common import canonical
from backend.common.canonical import ExternalLocation, Location
from backend.modules.auth.dependencies import is_guest
from backend.modules.auth.models import User
from backend.modules.courses.models import CourseInfo
from backend.modules.events.models import Event, EventStatus
from backend.modules.pages.models import Page, PageVisibility
from backend.modules.search.schemas import SearchKind, SourceDate
from backend.modules.search.sources import (
    COURSE_INFO,
    EVENTS,
    OPEN_EVENT_STATUSES,
    PAGES,
    PROFILES,
    SourceIndex,
    source_key,
)
from backend.modules.shared.visibility import RecordVisibility, is_site_admin, visible_to

MESSAGE_TITLE_CHARS = 80

# The credentials pair `get_creds_or_guest` returns.
Principal = tuple[dict, dict]


class Gate(Protocol):
    def admits(self, viewer: Principal) -> bool: ...


@dataclass(frozen=True)
class Ungated:
    def admits(self, viewer: Principal) -> bool:
        return True


@dataclass(frozen=True)
class Tiered:
    visibility: RecordVisibility

    def admits(self, viewer: Principal) -> bool:
        return visible_to(viewer, self.visibility)


@dataclass(frozen=True)
class EventGate:
    status: EventStatus
    creator_sub: str | None

    def admits(self, viewer: Principal) -> bool:
        if self.status in OPEN_EVENT_STATUSES or is_site_admin(viewer):
            return True
        return not is_guest(viewer) and viewer[0].get("sub") == self.creator_sub


@dataclass(frozen=True)
class Record:
    source: SourceIndex
    primary_key: int | str
    title: str
    location: Location | ExternalLocation
    gate: Gate
    date: SourceDate | None = None
    # A snippet's text when Meilisearch cropped none.
    text: str | None = None
    facts: tuple[str, ...] = ()
    visibility: PageVisibility | None = None

    @property
    def key(self) -> str:
        return source_key(self.source, self.primary_key)

    @property
    def kind(self) -> SearchKind:
        return self.source.kind


def _clean(text: Any) -> str:
    """One line: catalogue titles carry the PDF's line breaks."""
    return re.sub(r"\s+", " ", str(text)).strip() if text is not None else ""


def _facts(*values: Any) -> tuple[str, ...]:
    return tuple(cleaned for value in values if (cleaned := _clean(value)))


def _label(value: Any) -> str:
    """An enum value as words: `summer_school` → `Summer school`."""
    raw = getattr(value, "value", value)
    return _clean(str(raw).replace("_", " ")).capitalize() if raw else ""


def _coded_title(code: Any, title: Any) -> str:
    code, title = _clean(code), _clean(title)
    return f"{code} · {title}" if code and title else code or title


def page_record(
    page: Page, *, owner_name: str | None, viewer_sub: str | None, viewer_is_admin: bool
) -> Record:
    # The predicate asks only whether this viewer manages the Page, so the
    # viewer stands in for its admins (as `pages.policy.page_visibility` does).
    managers = {page.owner, viewer_sub} if viewer_is_admin else {page.owner}
    return Record(
        source=PAGES,
        primary_key=page.id,
        title=_clean(page.name),
        location=canonical.page(page.slug),
        gate=Tiered(RecordVisibility(tier=page.visibility, managers=managers)),
        date=SourceDate(role="updated", value=page.updated_at),
        text=page.description,
        facts=_facts(f"Owner {owner_name}" if owner_name else None),
        visibility=None if page.visibility == PageVisibility.public else page.visibility,
    )


def event_record(event: Event) -> Record:
    return Record(
        source=EVENTS,
        primary_key=event.id,
        title=_clean(event.name),
        location=canonical.event(event.id),
        gate=EventGate(status=event.status, creator_sub=event.creator_sub),
        date=SourceDate(role="starts", value=event.start_datetime),
        text=event.description,
        facts=_facts(
            _label(event.type),
            event.place,
            None if event.status == EventStatus.approved else _label(event.status),
        ),
    )


def course_info_record(course: CourseInfo) -> Record:
    return Record(
        source=COURSE_INFO,
        primary_key=course.id,
        title=_coded_title(course.code, course.title)
        if course.code != course.title
        else course.code,
        location=canonical.course_info(course.code),
        gate=Ungated(),
        text=course.description,
        facts=_facts(*course.aliases),
    )


def message_record(source: SourceIndex, document: dict[str, Any]) -> Record:
    """A Telegram message, titled by its first words and opened on `t.me`."""
    text = _clean(document.get("text"))
    posted = datetime.fromisoformat(document["date"])
    if len(text) > MESSAGE_TITLE_CHARS:
        text = text[:MESSAGE_TITLE_CHARS].rstrip() + "…"
    return Record(
        source=source,
        primary_key=document["id"],
        title=text,
        location=canonical.telegram_message(document["channel"], document["id"]),
        gate=Ungated(),
        date=SourceDate(
            role="posted", value=posted if posted.tzinfo else posted.replace(tzinfo=timezone.utc)
        ),
        text=document.get("text"),
        facts=_facts(f"@{document['channel']}", document.get("author")),
    )


def profile_record(user: User) -> Record | None:
    """A Profile is a Source with its handle; its address is `my.nuspace.kz/u/<handle>`."""
    if not user.handle:
        return None
    name = _clean(" ".join(part for part in (user.name, user.surname) if part))
    tier = user.profile_visibility
    return Record(
        source=PROFILES,
        primary_key=user.sub,
        title=name or user.handle,
        location=canonical.profile(user.handle),
        gate=Tiered(RecordVisibility(tier=tier, managers={user.sub})),
        text=user.bio,
        facts=_facts(f"@{user.handle}"),
        visibility=None if tier == PageVisibility.public else tier,
    )
