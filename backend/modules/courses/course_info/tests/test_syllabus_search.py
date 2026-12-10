import gzip
from pathlib import Path

import pytest
from backend.core.configs.config import config
from backend.modules.courses.course_info.import_catalog import Records, apply, index_sections
from backend.modules.search.dependencies import get_overview_model
from backend.modules.search.embeddings import DIMENSIONS, GeminiEmbedder
from backend.modules.search.search_agent import TOOL_NAME, ModelReply
from backend.tests.harness import Viewer
from fastapi import FastAPI
from google.genai import types

PILOT_CODES = ["MATH 251", "ELCE 205", "MATH 161"]


class PilotModel:
    async def turn(self, history, *, allow_search) -> ModelReply:
        prompt = history[0].parts[0].text
        if "дискретка?" in prompt:
            if len(history) == 1 and ("MATH 251" not in prompt or "ELCE 205" not in prompt):
                return ModelReply(
                    content=types.Content(
                        role="model",
                        parts=[
                            types.Part(
                                function_call=types.FunctionCall(
                                    name=TOOL_NAME,
                                    args={
                                        "queries": [
                                            {"query": "Discrete Mathematics", "kind": "course"}
                                        ]
                                    },
                                )
                            )
                        ],
                    )
                )
            return ModelReply(
                '{"answer":"Какой курс, MATH 251 или ELCE 205, '
                'и речь о кредитах или о весе экзамена?","sources":[]}'
            )
        if "мидтерм" in prompt:
            assert "Assessment Methods Weighting" in prompt and "Midterm 2 35%" in prompt
            return ModelReply('{"answer":"Мидтерм 2 весит 35%. [1]","sources":[1]}')
        assert "ECTS and Student Workload" in prompt
        assert "Credits: 6" in prompt
        return ModelReply('{"answer":"6 кредитов. [1]","sources":[1]}')


@pytest.mark.asyncio
async def test_pilot_groups_courses_and_answers_from_their_sections(
    app: FastAPI, member: Viewer, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    archive = Path(__file__).parents[1] / "course-info-full.json.gz"
    records = [
        record
        for record in Records.validate_json(gzip.decompress(archive.read_bytes()))
        if record.code in PILOT_CODES
    ]
    snapshot = tmp_path / "pilot.json"
    snapshot.write_bytes(Records.dump_json(records))
    dense_index = app.state.embeddings
    monkeypatch.setattr(app.state.config, "COURSE_INFO_SEARCH_ENABLED", True)
    monkeypatch.setattr(app.state, "embeddings", None)
    monkeypatch.setitem(app.dependency_overrides, get_overview_model, PilotModel)
    await apply(snapshot, include_grade_only=False)
    count = await index_sections(PILOT_CODES, text_only=True)
    assert count > len(PILOT_CODES)
    assert await index_sections(PILOT_CODES, text_only=True) == count

    async def search(query: str) -> list[dict]:
        response = await member.client.get(
            "/api/search/results", params={"q": query, "kind": "course"}
        )
        assert response.status_code == 200, response.text
        return response.json()["results"]

    async def overview(query: str) -> dict:
        response = await member.client.get("/api/search/overview", params={"q": query})
        assert response.status_code == 200, response.text
        return response.json()

    exact = await search("MATH 251")
    assert exact[0]["title"] == "MATH 251 · Discrete Mathematics"
    assert sum(row["id"] == exact[0]["id"] for row in exact) == 1
    broad = await search("дискретная математика")
    assert {result["title"] for result in broad} == {
        "MATH 251 · Discrete Mathematics",
        "ELCE 205 · Discrete Mathematics",
    }

    ambiguous = await overview("сколько весит дискретка?")
    assert "кредитах или о весе" in ambiguous["answer"]
    assert "MATH 251" in ambiguous["answer"] and "ELCE 205" in ambiguous["answer"]

    weight = await overview("сколько весит второй мидтерм в MATH 251?")
    assert weight["answer"] == "Мидтерм 2 весит 35%. [1]"
    (source,) = weight["sources"]
    assert source["id"] == exact[0]["id"]
    assert source["url"].endswith(
        "course=MATH%20251&syllabusSection=Assessment%20Methods%20Weighting"
    )

    credits = await overview("сколько кредитов в MATH 251?")
    assert credits["answer"] == "6 кредитов. [1]"
    assert credits["sources"][0]["title"].endswith("ECTS and Student Workload")

    async def embed(self, texts, *, task):
        return [
            ([1.0, 0.0] if value == "контрольная" or "Midterm 2 35%" in value else [0.0, 1.0])
            + [0.0] * (DIMENSIONS - 2)
            for value in texts
        ]

    assert await search("контрольная") == []
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(GeminiEmbedder, "embed", embed)
    monkeypatch.setattr(app.state, "embeddings", dense_index)
    assert await index_sections(PILOT_CODES) == count
    semantic = await search("контрольная")
    assert [row["id"] for row in semantic] == [exact[0]["id"]]

    record = next(record for record in records if record.code == "MATH 251")
    record.syllabus.sections = [
        section
        for section in record.syllabus.sections
        if section.title != "Assessment Methods Weighting"
    ]
    snapshot.write_bytes(Records.dump_json([record]))
    await apply(snapshot, include_grade_only=False)
    assert await search("контрольная") == []
