"""Where each kind of Source lives: its service, and its path on that service's host.

The backend's one copy of the canonical addresses in the route table
(`web/src/lib/hosts/constants.ts`, the source of truth, and the spec's table in
#416). When a route moves there, change its line here. Combine a `Location`
with `config.service_origin(location.service)` for the absolute URL: the origin
comes from the environment, never from a request header.

Sources without an address of their own can link to a filtered list.
"""

from dataclasses import dataclass
from urllib.parse import quote, urlencode

from backend.common.service_origin import Service


@dataclass(frozen=True)
class Location:
    """A path on one of the six hosts. `path` starts with `/`."""

    service: Service
    path: str
    query: str = ""

    def url(self, origin: str) -> str:
        """The absolute URL on `origin` (the service's origin, no trailing slash)."""
        return f"{origin}{self.path}?{self.query}" if self.query else f"{origin}{self.path}"


@dataclass(frozen=True)
class ExternalLocation:
    """A Source that opens off our hosts, e.g. a Telegram message on `t.me`."""

    origin: str
    path: str


def telegram_message(channel: str, message_id: int) -> ExternalLocation:
    return ExternalLocation("https://t.me", f"/{quote(channel)}/{message_id}")


def page(slug: str) -> Location:
    return Location("my", f"/p/{quote(slug)}")


def event(event_id: int) -> Location:
    return Location("events", f"/{event_id}")


def profile(handle: str) -> Location:
    return Location("my", f"/u/{quote(handle)}")


def course_statistics(code: str, *, term: str | None = None) -> Location:
    params = {"keyword": code} if code else {}
    if term:
        params["term"] = term
    return Location("courses", "/stats", urlencode(params, quote_via=quote))


def course_info(
    code: str, *, term: str | None = None, faculty: str | None = None, section: str | None = None
) -> Location:
    params = {"course": code}
    params.update(
        {
            key: value
            for key, value in {"term": term, "faculty": faculty, "section": section}.items()
            if value
        }
    )
    return Location("courses", "/stats", urlencode(params, quote_via=quote))
