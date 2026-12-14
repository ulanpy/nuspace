import json
from types import SimpleNamespace

import pytest
from backend.modules.search.overview import OverviewService
from backend.modules.search.overview_agent.harness import OverviewSearchAgent
from backend.modules.search.schemas import SearchKind, SearchResponse, SearchResult, Snippet
from backend.modules.search.search_agent import (
    TOOL_NAME,
    ModelReply,
    SearchQuery,
)
from google.genai import types

VIEWER = ({"sub": "viewer"}, {"role": "default"})
QUESTION = "как связаны линейная алгебра и дискретная математика в компьютер инж"


def _source(key: int, title: str) -> SearchResult:
    return SearchResult(
        id=f"course_info:{key}",
        kind=SearchKind.course,
        title=title,
        url=f"https://courses.nuspace.kz/stats?course={key}",
        host="courses.nuspace.kz",
        path="stats",
        snippet=Snippet(text=f"Syllabus for {title}."),
    )


def _call(*queries: str) -> types.Content:
    return types.Content(
        role="model",
        parts=[
            types.Part(
                function_call=types.FunctionCall(
                    id="call-to-search",
                    name=TOOL_NAME,
                    args={"queries": [{"query": query, "kind": "course"} for query in queries]},
                )
            )
        ],
    )


@pytest.mark.asyncio
async def test_comparison_looks_up_both_sides_and_cites_only_found_sources() -> None:
    discrete = _source(1, "MATH 251 · Discrete Mathematics")
    engineering = _source(2, "ELCE 205 · Discrete Mathematics")
    linear = _source(3, "MATH 273 · Linear Algebra with Applications")
    curriculum = _source(4, "ENG 100 · Engineering Foundations")
    seed = [discrete, engineering]
    results = {
        "Linear Algebra": [linear],
        "Discrete Mathematics": seed,
        "Computer Engineering curriculum": [curriculum],
    }
    issued = []
    first_call = _call("Linear Algebra", "Discrete Mathematics")

    async def lookup(viewer, item: SearchQuery) -> SearchResponse:
        assert viewer is VIEWER
        assert item.kind == SearchKind.course
        issued.append(item.query)
        return SearchResponse(
            query=item.query,
            kind=item.kind,
            offset=0,
            limit=3,
            results=results[item.query],
            estimated_total=0,
            counts={},
            next_offset=None,
        )

    class Search:
        async def search(self, viewer, **kwargs):
            return SimpleNamespace(results=seed)

        async def search_for_overview(self, viewer, item):
            return await lookup(viewer, item)

    class Model:
        async def turn(self, history, *, allow_search) -> ModelReply:
            assert QUESTION in history[0].parts[0].text
            assert discrete.title in history[0].parts[0].text
            if len(history) == 1:
                assert allow_search
                return ModelReply(content=first_call)
            assert history[1] == first_call
            (part,) = history[2].parts
            assert part.function_response.id == "call-to-search"
            assert part.function_response.response["results"][0]["sources"][0] == {
                "source": 3,
                "title": linear.title,
                "kind": "course",
                "section": "",
                "excerpt": f"Syllabus for {linear.title}.",
            }
            if len(history) == 3:
                assert allow_search
                return ModelReply(
                    content=_call(" linear algebra ", "Computer Engineering curriculum")
                )
            assert (
                history[4].parts[0].function_response.response["results"][0]["sources"][0]["title"]
                == curriculum.title
            )
            return ModelReply(
                json.dumps(
                    {
                        "type": "answer",
                        "answer": "Compare linear [3] and discrete [1].",
                        "sources": [3, 1, 99],
                    }
                )
            )

    answer = await OverviewService(Search(), Model()).overview(VIEWER, query=QUESTION)
    assert answer.answer == "Compare linear [3] and discrete [1]."
    assert [source.id for source in answer.sources] == [linear.id, discrete.id]
    assert issued == ["Linear Algebra", "Discrete Mathematics", "Computer Engineering curriculum"]


@pytest.mark.asyncio
async def test_invalid_tool_names_and_arguments_do_not_start_search() -> None:
    class Model:
        async def turn(self, history, *, allow_search):
            if len(history) > 1:
                assert all("error" in part.function_response.response for part in history[2].parts)
                return ModelReply('{"type":"abstain","answer":null,"sources":[]}')
            return ModelReply(
                content=types.Content(
                    role="model",
                    parts=[
                        types.Part(
                            function_call=types.FunctionCall(
                                name="execute_sql", args={"query": "SELECT"}
                            )
                        ),
                        types.Part(
                            function_call=types.FunctionCall(
                                name=TOOL_NAME, args={"queries": [{"query": " "}]}
                            )
                        ),
                    ],
                )
            )

    async def lookup(viewer, item):
        pytest.fail("Unvalidated input reached search")

    run = await OverviewSearchAgent(lookup, Model()).run(
        VIEWER, query=QUESTION, prompt=QUESTION, sources=[]
    )
    assert run.sources == []


@pytest.mark.asyncio
async def test_tool_call_limit_resets_for_each_of_three_rounds() -> None:
    issued = []
    turns = []

    class Model:
        async def turn(self, history, *, allow_search):
            round_index = len(turns)
            turns.append(allow_search)
            if round_index:
                responses = history[-1].parts
                assert len(responses) == 5
                assert responses[-1].function_response.response == {
                    "error": "Tool call limit reached for this round."
                }
            if not allow_search:
                return ModelReply('{"type":"abstain","answer":null,"sources":[]}')
            parts = []
            for i in range(5):
                part = _call(f"{round_index}:{i} first", f"{round_index}:{i} second").parts[0]
                part.function_call.id = f"{round_index}:{i}"
                parts.append(part)
            return ModelReply(content=types.Content(role="model", parts=parts))

    async def lookup(viewer, item):
        issued.append(item.query)

    await OverviewSearchAgent(lookup, Model()).run(
        VIEWER, query=QUESTION, prompt=QUESTION, sources=[]
    )

    assert turns == [True, True, True, False]
    assert issued == [
        f"{round_index}:{call_index} {query}"
        for round_index in range(3)
        for call_index in range(4)
        for query in ("first", "second")
    ]
