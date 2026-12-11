"""Read viewer-visible events and Pages as bounded Overview evidence."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated, Self
from urllib.parse import urlsplit

from fastapi import HTTPException
from pydantic import BaseModel, Field, StringConstraints, model_validator

from backend.common import canonical
from backend.common.datetime_utils import CAMPUS_TZ
from backend.common.schemas import Infra
from backend.common.service_origin import Service
from backend.modules.events.models import EventStatus
from backend.modules.events.schemas import EventFilter, EventResponse
from backend.modules.events.service import EventService
from backend.modules.pages.service import PageService
from backend.modules.search.records import Principal
from backend.modules.search.schemas import SearchKind, SearchResult

EVENTS_TOOL_NAME = "get_events"
PAGES_TOOL_NAME = "get_pages"
ITEM_LIMIT = 5
TEXT_LIMIT = 2400


class EventsQuery(EventFilter, extra="forbid", str_strip_whitespace=True):
    ids: list[Annotated[int, Field(gt=0, le=2**63 - 1)]] = Field(
        default_factory=list, max_length=ITEM_LIMIT
    )
    size: int = Field(default=ITEM_LIMIT, ge=1, le=ITEM_LIMIT)
    event_status: EventStatus | None = EventStatus.approved
    keyword: str | None = Field(default=None, min_length=1, max_length=256)

    @model_validator(mode="after")
    def validate_lookup_mode(self) -> Self:
        if self.ids and self.model_fields_set - {"ids"}:
            raise ValueError("Use event IDs alone or list filters without IDs")
        return self


class PagesQuery(BaseModel, extra="forbid", str_strip_whitespace=True):
    slugs: list[Annotated[str, StringConstraints(min_length=3, max_length=50)]] = Field(
        default_factory=list, max_length=ITEM_LIMIT
    )
    keyword: str | None = Field(default=None, min_length=1, max_length=256)
    has_content: bool = False
    page: int = Field(default=1, ge=1)
    size: int = Field(default=ITEM_LIMIT, ge=1, le=ITEM_LIMIT)
    text_offset: int = Field(
        default=0, ge=0, description="Use next_text_offset to continue reading a Page by slug."
    )

    @model_validator(mode="after")
    def validate_lookup_mode(self) -> Self:
        if self.slugs and self.model_fields_set - {"slugs", "text_offset"}:
            raise ValueError("Use Page slugs alone or list filters without slugs")
        if self.text_offset and len(self.slugs) != 1:
            raise ValueError("Continue reading one Page at a time by slug")
        return self


@dataclass(frozen=True)
class ContentResults:
    rows: list[tuple[SearchResult, dict]]
    has_next: bool = False


class OverviewContentTools:
    def __init__(
        self,
        events: EventService,
        pages: PageService,
        infra: Infra,
        service_origin: Callable[[Service], str],
    ) -> None:
        self.events = events
        self.pages = pages
        self.infra = infra
        self.service_origin = service_origin

    def _source(
        self, kind: SearchKind, id: int, title: str, location: canonical.Location
    ) -> SearchResult:
        origin = self.service_origin(location.service)
        return SearchResult(
            id=f"{kind.value}:{id}",
            kind=kind,
            title=title,
            url=location.url(origin),
            host=urlsplit(origin).netloc,
            path=location.path.lstrip("/"),
        )

    def _event(self, event: EventResponse) -> tuple[SearchResult, dict]:
        return self._source(SearchKind.event, event.id, event.name, canonical.event(event.id)), {
            "id": event.id,
            "title": event.name,
            "description": event.description[:TEXT_LIMIT],
            "place": event.place,
            "starts_at": event.start_datetime.astimezone(CAMPUS_TZ).isoformat(),
            "ends_at": event.end_datetime.astimezone(CAMPUS_TZ).isoformat(),
            "status": event.status.value,
            "type": event.type.value,
            "registration_policy": event.policy.value,
        }

    async def get_events(self, viewer: Principal, request: EventsQuery) -> ContentResults:
        if request.ids:
            rows = []
            for event_id in dict.fromkeys(request.ids):
                try:
                    event = await self.events.get_event_by_id(event_id, viewer)
                except HTTPException as exc:
                    if exc.status_code not in (403, 404):
                        raise
                else:
                    rows.append(self._event(event))
            return ContentResults(rows)
        event_filter = EventFilter.model_validate(request.model_dump(exclude={"ids"}))
        response = await self.events.get_events(viewer, event_filter)
        return ContentResults([self._event(event) for event in response.items], response.has_next)

    async def get_pages(self, viewer: Principal, request: PagesQuery) -> ContentResults:
        if request.slugs:
            rows = []
            for slug in dict.fromkeys(request.slugs):
                try:
                    page = await self.pages.get_readable_page(slug, viewer)
                except HTTPException as exc:
                    if exc.status_code not in (403, 404):
                        raise
                    continue
                owner = page.owner_user
                start = request.text_offset
                end = start + TEXT_LIMIT
                data = {
                    "slug": page.slug,
                    "title": page.name,
                    "description": (page.description or "")[:TEXT_LIMIT],
                    "content": page.content_text[start:end],
                    "next_text_offset": end if len(page.content_text) > end else None,
                    "updated_at": page.updated_at.isoformat(),
                }
                if owner is not None:
                    data["owner"] = " ".join(part for part in (owner.name, owner.surname) if part)
                rows.append(
                    (
                        self._source(
                            SearchKind.page, page.id, page.name, canonical.page(page.slug)
                        ),
                        data,
                    )
                )
            return ContentResults(rows)

        response = await self.pages.list_browsable_pages(
            self.infra,
            viewer,
            page=request.page,
            size=request.size,
            keyword=request.keyword,
            has_content=request.has_content,
        )
        return ContentResults(
            [
                (
                    self._source(SearchKind.page, page.id, page.name, canonical.page(page.slug)),
                    {
                        "slug": page.slug,
                        "title": page.name,
                        "description": (page.description or "")[:TEXT_LIMIT],
                        "updated_at": page.updated_at.isoformat(),
                    },
                )
                for page in response.items
            ],
            response.has_next,
        )
