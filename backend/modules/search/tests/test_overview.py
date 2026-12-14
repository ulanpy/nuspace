"""The AI Overview (#445): the service below the model seam, and the 401 over HTTP."""

import asyncio
import json
import logging
from datetime import date
from types import SimpleNamespace

import pytest
from backend.modules.search import overview
from backend.modules.search.dependencies import get_overview_model, get_overview_seed_store
from backend.modules.search.overview import OverviewService
from backend.modules.search.overview_seed import OverviewSeedStore
from backend.modules.search.schemas import (
    SearchKind,
    SearchResponse,
    SearchResult,
    Snippet,
    SourceDate,
)
from backend.modules.search.search_agent import ModelReply
from backend.modules.search.service import SearchService
from backend.tests.harness import Viewer

VIEWER_SUB = "viewer-sub-that-must-not-be-logged"
VIEWER = ({"sub": VIEWER_SUB}, {"role": "default"})


def _source(n: int, text: str = "Meets on Fridays.") -> SearchResult:
    return SearchResult(
        id=f"page:{n}",
        kind=SearchKind.page,
        title=f"Club {n}",
        url=f"https://my.nuspace.kz/p/club-{n}",
        host="my.nuspace.kz",
        path=f"p/club-{n}",
        date=SourceDate(role="updated", value=date(2030, 1, 1)),
        snippet=Snippet(text=text),
    )


class FakeSearch:
    def __init__(self, results: list[SearchResult]) -> None:
        self.results = results

    async def search(self, viewer, **kwargs):
        return SimpleNamespace(results=self.results)

    async def search_for_overview(self, viewer, item):
        pytest.fail("These responses should exit the harness directly")


class FakeModel:
    def __init__(self, reply: dict | str | None = None, *, delay: float = 0) -> None:
        self.reply = reply
        self.delay = delay
        self.prompts: list[str] = []

    async def turn(self, history, *, allow_search) -> ModelReply:
        self.prompts.append(history[0].parts[0].text)
        assert allow_search
        await asyncio.sleep(self.delay)
        reply = self.reply
        if isinstance(reply, dict) and "type" not in reply:
            reply = {"type": "answer" if reply.get("answer") else "abstain", **reply}
        text = reply if isinstance(reply, str) else json.dumps(reply)
        return ModelReply(text=text, input_tokens=120, output_tokens=30)


async def _run(results: list[SearchResult], model: FakeModel):
    service = OverviewService(FakeSearch(results), model)  # type: ignore[arg-type]
    return await service.overview(VIEWER, query="ai clubs")


THREE = [_source(1), _source(2), _source(3)]


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("math 251 статистику за fa 2024", "Response language: Russian"),
        ("MATH 251 бойынша бағалар", "Response language: Kazakh"),
        ("MATH 251 grades", "Current campus time"),
    ],
)
def test_overview_detects_language_from_query_words(query, expected):
    prompt, _ = overview.build_prompt(query, THREE)
    assert prompt.splitlines()[1].startswith(expected)


@pytest.mark.asyncio
async def test_one_source_can_answer_on_the_first_turn():
    model = FakeModel({"answer": "A [1].", "sources": [1]})
    response = await _run([_source(1)], model)
    assert response.answer == "A [1]."
    assert len(model.prompts) == 1


@pytest.mark.asyncio
async def test_answer_binds_citations_and_drops_out_of_range():
    model = FakeModel({"answer": "Two clubs meet [1][3].", "sources": [1, 3, 99, 0, 1]})
    response = await _run(THREE, model)
    assert response.answer == "Two clubs meet [1][3]."
    assert [(s.n, s.id, s.url) for s in response.sources] == [
        (1, "page:1", "https://my.nuspace.kz/p/club-1"),
        (3, "page:3", "https://my.nuspace.kz/p/club-3"),
    ]


@pytest.mark.asyncio
async def test_null_answer_is_an_abstention():
    response = await _run(THREE, FakeModel({"answer": None, "sources": []}))
    assert response.answer is None and response.sources == []


@pytest.mark.asyncio
async def test_sources_are_labelled_data_lines_cropped_to_thirty_words():
    model = FakeModel({"answer": None, "sources": []})
    long_text = " ".join(f"w{i}" for i in range(100))
    await _run([_source(1, long_text), _source(2), _source(3)], model)
    line = next(each for each in model.prompts[0].splitlines() if each.startswith("[1]"))
    assert line.startswith("[1] page · my.nuspace.kz/p/club-1 · 2030-01-01 · Club 1 — w0 ")
    assert "w29" in line and "w30" not in line


@pytest.mark.asyncio
async def test_sources_past_the_input_cap_are_dropped_whole(monkeypatch):
    monkeypatch.setattr(
        overview,
        "INITIAL_CONTEXT_TOKEN_ESTIMATE",
        overview.estimate_tokens(overview.SYSTEM_PROMPT) + 300,
    )
    model = FakeModel({"answer": None, "sources": []})
    await _run([_source(n, "word " * 30) for n in range(1, 11)], model)
    lines = [each for each in model.prompts[0].splitlines() if each.startswith("[")]
    assert 3 <= len(lines) < 10
    assert all(each.endswith("word …") or each.endswith("word") for each in lines)
    assert [each.split()[0] for each in lines] == [f"[{n}]" for n in range(1, len(lines) + 1)]


@pytest.mark.asyncio
async def test_timeout_collapses_to_no_overview(monkeypatch):
    monkeypatch.setattr("backend.modules.search.overview_agent.harness.AGENT_TIMEOUT_SECONDS", 0.05)
    response = await _run(THREE, FakeModel({"answer": "late", "sources": [1]}, delay=1))
    assert response.answer is None


@pytest.mark.asyncio
async def test_bad_model_output_collapses_to_no_overview():
    for reply in ("not json", ""):
        assert (await _run(THREE, FakeModel(reply))).answer is None


@pytest.mark.asyncio
async def test_answer_requires_matching_inline_citations_and_accepts_clarification():
    mismatched = {"type": "answer", "answer": "A [99].", "sources": [1]}
    assert (await _run(THREE, FakeModel(mismatched))).answer is None
    question = {"type": "clarification", "answer": "Which course?", "sources": []}
    assert (await _run(THREE, FakeModel(question))).answer == "Which course?"


@pytest.mark.asyncio
async def test_log_record_carries_no_viewer_id(caplog):
    caplog.set_level(logging.INFO, logger=overview.logger.name)
    await _run(THREE, FakeModel({"answer": "A [1].", "sources": [1]}))
    records = [r for r in caplog.records if r.getMessage().startswith("ai_overview")]
    assert len(records) == 1
    record = records[0]
    assert record.outcome == "answered"
    assert (record.source_count, record.input_tokens, record.output_tokens) == (
        3,
        120,
        30,
    )
    assert VIEWER_SUB not in repr(record.__dict__)
    assert "ai clubs" not in repr(record.__dict__)


@pytest.mark.asyncio
async def test_no_call_is_logged(caplog):
    caplog.set_level(logging.INFO, logger=overview.logger.name)
    await _run([_source(1)], FakeModel())
    assert [r.outcome for r in caplog.records if hasattr(r, "outcome")] == ["abstained"]


@pytest.mark.asyncio
async def test_guest_gets_401(guest: Viewer):
    response = await guest.client.get("/api/search/overview", params={"q": "ai"})
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_first_page_evidence_is_reused_and_bound_to_the_viewer(
    app, member, owner, monkeypatch
):
    class MemoryRedis:
        def __init__(self):
            self.values = {}

        async def set(self, key, value, *, ex):
            self.values[key] = value

        async def get(self, key):
            return self.values.get(key)

    store = OverviewSeedStore(MemoryRedis())
    model = FakeModel({"answer": "Proofs [1].", "sources": [1]})
    monkeypatch.setitem(app.dependency_overrides, get_overview_seed_store, lambda: store)
    monkeypatch.setitem(app.dependency_overrides, get_overview_model, lambda: model)
    searched = []

    async def search(self, viewer, *, query, kind, offset=0, limit=10):
        searched.append(viewer[0]["sub"])
        source = _source(1).model_copy(update={"id": "course_info:1", "kind": SearchKind.course})
        source._course_section = ("Course Outline", "Proofs and induction.")
        return SearchResponse(
            query=query,
            kind=kind,
            offset=offset,
            limit=limit,
            results=[source],
            counts={},
            estimated_total=1,
            next_offset=None,
        )

    monkeypatch.setattr(SearchService, "search", search)
    params = {"q": "MATH 251", "kind": "course"}
    first = await member.client.get("/api/search/results", params=params)
    assert first.status_code == 200
    seed = first.json()["overview_seed"]
    assert seed
    response = await member.client.get("/api/search/overview", params={**params, "seed": seed})
    assert response.json()["answer"] == "Proofs [1]."
    assert "Proofs and induction." in model.prompts[-1]
    assert searched == [member.sub]

    denied_seed = await owner.client.get("/api/search/overview", params={**params, "seed": seed})
    assert denied_seed.status_code == 200
    assert searched == [member.sub, owner.sub]
