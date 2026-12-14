"""Bounded Gemini tool calls over the viewer's existing search results."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Protocol

from google.genai import types
from pydantic import BaseModel, Field

from backend.modules.search.content_tools import (
    EVENTS_TOOL_NAME,
    PAGES_TOOL_NAME,
    EventsQuery,
    PagesQuery,
)
from backend.modules.search.grade_tool import (
    GRADE_REPORTS_TOOL_NAME,
    GradeReportsQuery,
    GradeReportsResult,
)
from backend.modules.search.records import Principal
from backend.modules.search.schemas import SearchKind, SearchResponse, SearchResult

TOOL_NAME = "search_nuspace"
MAX_ROUNDS = 3
MAX_TOOL_CALLS_PER_ROUND = 4
SEARCH_LIMIT = 3
AGENT_TIMEOUT_SECONDS = 18


class SearchQuery(BaseModel, str_strip_whitespace=True, extra="forbid"):
    query: str = Field(min_length=1, max_length=256)
    kind: SearchKind | None = None


class SearchCall(BaseModel, extra="forbid"):
    queries: list[SearchQuery] = Field(min_length=1, max_length=2)


def _tool_schema(request: type[BaseModel]) -> dict:
    schema = request.model_json_schema()
    schema["properties"]["progress_title"] = {
        "type": "string",
        "maxLength": 100,
        "description": "Short user-visible description of this action in the user's language.",
    }
    return schema


OVERVIEW_TOOLS = types.Tool(
    function_declarations=[
        types.FunctionDeclaration(
            name=TOOL_NAME,
            description=(
                "Search Nuspace as the current viewer. Use two focused queries for comparisons."
            ),
            parameters_json_schema=_tool_schema(SearchCall),
        ),
        types.FunctionDeclaration(
            name=EVENTS_TOOL_NAME,
            description=(
                "Read exact event times, location, status and description. Pass one or more "
                "event IDs alone, or list events by filters such as date range and type. "
                "Use explicit timezone offsets in date filters. Results follow viewer access."
            ),
            parameters_json_schema=_tool_schema(EventsQuery),
        ),
        types.FunctionDeclaration(
            name=PAGES_TOOL_NAME,
            description=(
                "Read Page descriptions, owners and text by exact slugs, or browse by "
                "keyword and has_content. Use the slug in a search result's /p/<slug> path. "
                "List filters return summaries; pass exact slugs to read page text."
            ),
            parameters_json_schema=_tool_schema(PagesQuery),
        ),
        types.FunctionDeclaration(
            name=GRADE_REPORTS_TOOL_NAME,
            description=(
                "Read saved historical grade reports by exact course code with term, section "
                "and instructor filters. Use summary=true only when aggregating across sections. "
                "Pass all compared course codes together for the latest shared reporting term. "
                "For each course's latest available grade reports, use latest_per_course. "
                "This tool cannot establish when a course was last offered."
            ),
            parameters_json_schema=_tool_schema(GradeReportsQuery),
        ),
    ]
)


@dataclass(frozen=True)
class ModelReply:
    text: str = ""
    content: types.Content | None = None
    input_tokens: int = 0
    output_tokens: int = 0
    thinking_tokens: int = 0


@dataclass
class RunStats:
    model: str = "unknown"
    model_calls: int = 0
    tool_calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    thinking_tokens: int = 0
    usage_complete: bool = False
    finish_reason: str | None = None


class OverviewModel(Protocol):
    async def turn(self, history: list[types.Content], *, allow_search: bool) -> ModelReply: ...


ViewerSearch = Callable[[Principal, SearchQuery], Awaitable[SearchResponse]]
GradeLookup = Callable[[GradeReportsQuery], Awaitable[GradeReportsResult]]
ProgressCallback = Callable[[str], None]


@dataclass(frozen=True)
class OverviewRun:
    reply: ModelReply
    sources: list[SearchResult]


def _summary(number: int, source: SearchResult) -> dict[str, str | int]:
    section, excerpt = source._course_section or ("", source.snippet.text if source.snippet else "")
    summary: dict[str, str | int] = {
        "source": number,
        "title": source.title,
        "kind": source.kind.value,
        "section": section,
        "excerpt": " ".join(excerpt.split())[:900],
    }
    if source.kind is SearchKind.event:
        summary["id"] = int(source.id.removeprefix("event:"))
    if source.kind is SearchKind.page:
        summary["slug"] = source.path.removeprefix("p/")
    return summary
