"""Bounded Gemini tool calls over the viewer's existing search results."""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Protocol

from google.genai import types
from pydantic import BaseModel, Field, ValidationError

from backend.modules.search.grade_tool import (
    GRADE_STATS_TOOL_NAME,
    GradeStatsQuery,
    GradeStatsResult,
)
from backend.modules.search.records import Principal
from backend.modules.search.schemas import SearchKind, SearchResponse, SearchResult

TOOL_NAME = "search_nuspace"
MAX_ROUNDS = 2
MAX_SEARCHES = 4
SEARCH_LIMIT = 3
AGENT_TIMEOUT_SECONDS = 18


class SearchQuery(BaseModel, str_strip_whitespace=True, extra="forbid"):
    query: str = Field(min_length=1, max_length=256)
    kind: SearchKind | None = None


class SearchCall(BaseModel, extra="forbid"):
    queries: list[SearchQuery] = Field(min_length=1, max_length=2)


OVERVIEW_TOOLS = types.Tool(
    function_declarations=[
        types.FunctionDeclaration(
            name=TOOL_NAME,
            description=(
                "Search Nuspace as the current viewer. Use two focused queries for comparisons."
            ),
            parameters_json_schema=SearchCall.model_json_schema(),
        ),
        types.FunctionDeclaration(
            name=GRADE_STATS_TOOL_NAME,
            description=(
                "Read historical course grades by exact course code. Use this for grade "
                "likelihood, difficulty, average GPA, and A–F comparisons. Pass all course "
                "codes together to compare them over the latest shared reporting term. "
                "For each course's latest available grade reports, use latest_per_course. "
                "This tool cannot establish when a course was last offered."
            ),
            parameters_json_schema=GradeStatsQuery.model_json_schema(),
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
GradeLookup = Callable[[GradeStatsQuery], Awaitable[GradeStatsResult]]


@dataclass(frozen=True)
class OverviewRun:
    reply: ModelReply
    sources: list[SearchResult]


def _summary(number: int, source: SearchResult) -> dict[str, str | int]:
    section, excerpt = source._course_section or ("", source.snippet.text if source.snippet else "")
    return {
        "source": number,
        "title": source.title,
        "kind": source.kind.value,
        "section": section,
        "excerpt": " ".join(excerpt.split())[:900],
    }


class OverviewSearchAgent:
    def __init__(
        self, search: ViewerSearch, model: OverviewModel, *, grades: GradeLookup | None = None
    ) -> None:
        self.search = search
        self.model = model
        self.grades = grades

    async def run(
        self, viewer: Principal, *, query: str, prompt: str, sources: list[SearchResult]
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
        remaining = MAX_SEARCHES
        input_tokens = output_tokens = 0
        async with asyncio.timeout(AGENT_TIMEOUT_SECONDS):
            for round_index in range(MAX_ROUNDS + 1):
                allow_search = bool(remaining) and round_index < MAX_ROUNDS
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
                for call in calls:
                    if call.name == GRADE_STATS_TOOL_NAME and self.grades and remaining:
                        data: dict = {"error": "Use new course codes and the declared schema."}
                        try:
                            request = GradeStatsQuery.model_validate(call.args or {})
                            key = request.model_copy(
                                update={"codes": sorted(code.upper() for code in request.codes)}
                            ).model_dump_json()
                            if key not in seen_grades:
                                seen_grades.add(key)
                                remaining -= 1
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
                            SearchCall.model_validate(call.args or {})
                            if call.name == TOOL_NAME
                            else None
                        )
                    except ValidationError:
                        payload = None
                    queries = []
                    for item in payload.queries if payload else []:
                        key = (item.query.casefold(), item.kind)
                        if remaining and key not in seen:
                            seen.add(key)
                            queries.append(item)
                            remaining -= 1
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
