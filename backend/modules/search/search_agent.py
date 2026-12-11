"""Bounded Gemini tool calls over the viewer's existing search results."""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Protocol

from fastapi import HTTPException
from google.genai import types
from pydantic import BaseModel, Field, ValidationError

from backend.modules.search.content_tools import (
    EVENTS_TOOL_NAME,
    PAGES_TOOL_NAME,
    EventsQuery,
    OverviewContentTools,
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


class OverviewSearchAgent:
    def __init__(
        self,
        search: ViewerSearch,
        model: OverviewModel,
        *,
        grades: GradeLookup | None = None,
        content: OverviewContentTools | None = None,
    ) -> None:
        self.search = search
        self.model = model
        self.grades = grades
        self.content = content

    async def run(
        self,
        viewer: Principal,
        *,
        query: str,
        prompt: str,
        sources: list[SearchResult],
        on_progress: ProgressCallback | None = None,
    ) -> OverviewRun:
        history = [types.Content(role="user", parts=[types.Part.from_text(text=prompt)])]
        evidence = list(sources)

        def evidence_key(source: SearchResult):
            return source.id, source.url, source.title, source._course_section

        numbers = {evidence_key(source): n for n, source in enumerate(evidence, 1)}

        def register(source: SearchResult) -> int:
            key = evidence_key(source)
            if key not in numbers:
                evidence.append(source)
                numbers[key] = len(evidence)
            return numbers[key]

        seen = {(query.casefold(), None)}
        seen_grades: set[str] = set()
        seen_content: set[tuple[str, str]] = set()
        input_tokens = output_tokens = 0
        async with asyncio.timeout(AGENT_TIMEOUT_SECONDS):
            for round_index in range(MAX_ROUNDS + 1):
                allow_search = round_index < MAX_ROUNDS
                reply = await self.model.turn(history, allow_search=allow_search)
                input_tokens += reply.input_tokens
                output_tokens += reply.output_tokens
                calls = [
                    part.function_call
                    for part in (reply.content.parts or [] if reply.content else [])
                    if part.function_call
                ]
                if not calls:
                    return OverviewRun(
                        ModelReply(
                            text=reply.text, input_tokens=input_tokens, output_tokens=output_tokens
                        ),
                        evidence,
                    )
                if not allow_search or reply.content is None:
                    break
                history.append(reply.content)
                tool_results = []
                for call_index, call in enumerate(calls):
                    if call_index >= MAX_TOOL_CALLS_PER_ROUND:
                        tool_results.append(
                            types.Part(
                                function_response=types.FunctionResponse(
                                    name=call.name,
                                    id=call.id,
                                    response={"error": "Tool call limit reached for this round."},
                                )
                            )
                        )
                        continue
                    args = dict(call.args or {})
                    raw_title = args.pop("progress_title", None)
                    title = " ".join(raw_title.split())[:100] if isinstance(raw_title, str) else ""
                    if call.name in (EVENTS_TOOL_NAME, PAGES_TOOL_NAME) and self.content:
                        data: dict = {"error": "Use new filters or IDs and the declared schema."}
                        try:
                            request_type = (
                                EventsQuery if call.name == EVENTS_TOOL_NAME else PagesQuery
                            )
                            content_request = request_type.model_validate(args)
                            key = (call.name, content_request.model_dump_json())
                            if key not in seen_content:
                                seen_content.add(key)
                                if on_progress and title:
                                    on_progress(title)
                                if isinstance(content_request, EventsQuery):
                                    details = await self.content.get_events(viewer, content_request)
                                else:
                                    details = await self.content.get_pages(viewer, content_request)
                                data = {
                                    "items": [
                                        {**item, "source": register(source)}
                                        for source, item in details.rows
                                    ],
                                    "has_next": details.has_next,
                                }
                        except ValidationError:
                            pass
                        except HTTPException as exc:
                            if exc.status_code not in (403, 404):
                                raise
                            data = {"items": [], "has_next": False}
                        tool_results.append(
                            types.Part(
                                function_response=types.FunctionResponse(
                                    name=call.name,
                                    id=call.id,
                                    response=data,
                                )
                            )
                        )
                        continue
                    if call.name == GRADE_REPORTS_TOOL_NAME and self.grades:
                        data: dict = {"error": "Use new course codes and the declared schema."}
                        try:
                            request = GradeReportsQuery.model_validate(args)
                            key = request.model_copy(
                                update={"codes": sorted(code.upper() for code in request.codes)}
                            ).model_dump_json()
                            if key not in seen_grades:
                                seen_grades.add(key)
                                if on_progress and title:
                                    on_progress(title)
                                grades = await self.grades(request)
                                data = {
                                    "courses": [
                                        {**stats, "source": register(source)}
                                        for source, stats in grades.rows
                                    ],
                                    "missing_codes": grades.missing_codes,
                                    "shared_term": grades.shared_term,
                                    "data_scope": "historical_grade_reports_only",
                                }
                        except ValidationError:
                            pass
                        tool_results.append(
                            types.Part(
                                function_response=types.FunctionResponse(
                                    name=call.name,
                                    id=call.id,
                                    response=data,
                                )
                            )
                        )
                        continue
                    try:
                        payload = (
                            SearchCall.model_validate(args) if call.name == TOOL_NAME else None
                        )
                    except ValidationError:
                        payload = None
                    queries = []
                    for item in payload.queries if payload else []:
                        key = (item.query.casefold(), item.kind)
                        if key not in seen:
                            seen.add(key)
                            queries.append(item)
                    if queries and on_progress and title:
                        on_progress(title)
                    rows = await asyncio.gather(
                        *(self.search(viewer, item) for item in queries), return_exceptions=True
                    )
                    summaries = []
                    for item, row in zip(queries, rows, strict=True):
                        hits = []
                        if isinstance(row, SearchResponse):
                            for source in row.results[:SEARCH_LIMIT]:
                                hits.append(_summary(register(source), source))
                        summaries.append({"query": item.query, "sources": hits})
                    tool_results.append(
                        types.Part(
                            function_response=types.FunctionResponse(
                                name=call.name,
                                id=call.id,
                                response={"results": summaries}
                                if summaries
                                else {"error": "Use a fresh query and the declared tool schema."},
                            )
                        )
                    )
                history.append(types.Content(role="user", parts=tool_results))
        return OverviewRun(
            ModelReply(input_tokens=input_tokens, output_tokens=output_tokens), evidence
        )
