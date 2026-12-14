"""ADK tools backed by the existing viewer-aware search services."""

import asyncio

from fastapi import HTTPException
from google.adk.tools import BaseTool, ToolContext
from google.genai import types
from pydantic import ValidationError

from backend.modules.search.content_tools import (
    EVENTS_TOOL_NAME,
    PAGES_TOOL_NAME,
    EventsQuery,
    PagesQuery,
)
from backend.modules.search.grade_tool import GRADE_REPORTS_TOOL_NAME, GradeReportsQuery
from backend.modules.search.overview_agent.evidence import Evidence
from backend.modules.search.schemas import SearchResponse
from backend.modules.search.search_agent import (
    MAX_TOOL_CALLS_PER_ROUND,
    OVERVIEW_TOOLS,
    SEARCH_LIMIT,
    TOOL_NAME,
    SearchCall,
    _summary,
)


class OverviewTools:
    """All mutable state is scoped to one viewer and one invocation."""

    def __init__(self, viewer, query, sources, search, grades, content, on_progress, stats):
        self.viewer = viewer
        self.search = search
        self.grades = grades
        self.content = content
        self.on_progress = on_progress
        self.evidence = Evidence(sources)
        self.seen = {(query.casefold(), None)}
        self.seen_grades = set()
        self.seen_content = set()
        self.calls_this_round = 0
        self.lock = asyncio.Lock()
        self.stats = stats

    def declarations(self) -> list[BaseTool]:
        return [
            OverviewTool(declaration, self) for declaration in OVERVIEW_TOOLS.function_declarations
        ]

    async def execute(self, name: str, args: dict) -> dict:
        self.calls_this_round += 1
        self.stats.tool_calls += 1
        if self.calls_this_round > MAX_TOOL_CALLS_PER_ROUND:
            return {"error": "Tool call limit reached for this round."}
        args = dict(args)
        raw_title = args.pop("progress_title", None)
        title = " ".join(raw_title.split())[:100] if isinstance(raw_title, str) else ""

        def progress() -> None:
            if self.on_progress and title:
                self.on_progress(title)

        if name in (EVENTS_TOOL_NAME, PAGES_TOOL_NAME) and self.content:
            try:
                request_type = EventsQuery if name == EVENTS_TOOL_NAME else PagesQuery
                request = request_type.model_validate(args)
                key = (name, request.model_dump_json())
                if key not in self.seen_content:
                    self.seen_content.add(key)
                    progress()
                    if isinstance(request, EventsQuery):
                        details = await self.content.get_events(self.viewer, request)
                    else:
                        details = await self.content.get_pages(self.viewer, request)
                    return {
                        "items": [
                            {**item, "source": self.evidence.register(source)}
                            for source, item in details.rows
                        ],
                        "has_next": details.has_next,
                    }
            except ValidationError:
                pass
            except HTTPException as exc:
                if exc.status_code not in (403, 404):
                    raise
                return {"items": [], "has_next": False}
            return {"error": "Use new filters or IDs and the declared schema."}

        if name == GRADE_REPORTS_TOOL_NAME and self.grades:
            try:
                request = GradeReportsQuery.model_validate(args)
                key = request.model_copy(
                    update={"codes": sorted(c.upper() for c in request.codes)}
                ).model_dump_json()
                if key not in self.seen_grades:
                    self.seen_grades.add(key)
                    progress()
                    grades = await self.grades(request)
                    return {
                        "courses": [
                            {**stats, "source": self.evidence.register(source)}
                            for source, stats in grades.rows
                        ],
                        "missing_codes": grades.missing_codes,
                        "shared_term": grades.shared_term,
                        "data_scope": "historical_grade_reports_only",
                    }
            except ValidationError:
                pass
            return {"error": "Use new course codes and the declared schema."}

        try:
            payload = SearchCall.model_validate(args) if name == TOOL_NAME else None
        except ValidationError:
            payload = None
        queries = []
        for item in payload.queries if payload else []:
            key = (item.query.casefold(), item.kind)
            if key not in self.seen:
                self.seen.add(key)
                queries.append(item)
        if queries:
            progress()
        rows = await asyncio.gather(
            *(self.search(self.viewer, item) for item in queries), return_exceptions=True
        )
        summaries = []
        for item, row in zip(queries, rows, strict=True):
            hits = []
            if isinstance(row, SearchResponse):
                for source in row.results[:SEARCH_LIMIT]:
                    hits.append(_summary(self.evidence.register(source), source))
            summaries.append({"query": item.query, "sources": hits})
        return (
            {"results": summaries}
            if summaries
            else {"error": "Use a fresh query and the declared tool schema."}
        )


class OverviewTool(BaseTool):
    def __init__(self, declaration: types.FunctionDeclaration, runtime: OverviewTools) -> None:
        super().__init__(name=declaration.name, description=declaration.description or "")
        self.declaration = declaration
        self.runtime = runtime

    def _get_declaration(self) -> types.FunctionDeclaration:
        return self.declaration

    async def run_async(self, *, args: dict, tool_context: ToolContext) -> dict:
        # ADK can execute tools concurrently; the request's database session is shared.
        async with self.runtime.lock:
            return await self.runtime.execute(self.name, args)
