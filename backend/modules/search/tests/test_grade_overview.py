import csv
import json
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
from backend.modules.courses.csv_parsers.grade_reports import csv_row_to_grade_report
from backend.modules.courses.models import CourseInfo, CourseInfoCode
from backend.modules.search.dependencies import get_overview_model
from backend.modules.search.grade_tool import (
    GRADE_REPORTS_TOOL_NAME,
    GradeReportsQuery,
    load_grade_reports,
)
from backend.modules.search.search_agent import ModelReply
from google.genai import types
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker


@pytest.mark.asyncio
async def test_statistics_tool_uses_filtered_grade_reports(
    db: async_sessionmaker[AsyncSession],
) -> None:
    csv_dir = Path(__file__).parents[2] / "courses" / "csv_parsers" / "csvs"
    rows = []
    for filename in ("SP2026.csv", "FA2025.csv"):
        with (csv_dir / filename).open(encoding="utf-8-sig", newline="") as stream:
            rows.extend(row for row in csv.DictReader(stream) if row["course_code"] == "MATH 251")

    async with db.begin() as session:
        course = CourseInfo(code="MATH 251", title="Discrete Mathematics", aliases=[])
        engineering_course = CourseInfo(code="ELCE 205", title="Discrete Mathematics", aliases=[])
        session.add_all([course, engineering_course])
        await session.flush()
        session.add(CourseInfoCode(code=course.code, course_info_id=course.id))
        session.add(
            CourseInfoCode(code=engineering_course.code, course_info_id=engineering_course.id)
        )
        engineering_report = csv_row_to_grade_report(
            {**rows[0], "course_code": "ELCE 205", "term": "SP2025", "avg_gpa": "3.10"}
        )
        engineering_report.course_infos = [engineering_course]
        session.add(engineering_report)
        for row in [*rows, rows[0], {**rows[0], "faculty": "Another Instructor"}]:
            report = csv_row_to_grade_report(row)
            report.course_infos = [course]
            session.add(report)

    async def stats(codes=None, **options):
        async with db() as session:
            return await load_grade_reports(
                session,
                GradeReportsQuery(codes=codes or ["MATH 251"], **{"summary": True, **options}),
                lambda _: "https://courses.nuspace.kz",
            )

    latest = await stats()
    ((source, data),) = latest.rows
    assert data["term"] == "SP2026"
    assert data["average_gpa"] == {"value": 2.58, "grades": 140, "sections": 2}
    assert data["letter_grades"]["counts"]["F"] == 11
    assert data["letter_grades"]["total"] == 140
    assert parse_qs(urlsplit(source.url).query) == {"course": ["MATH 251"], "term": ["SP2026"]}

    separate = await stats(["MATH 251", "ELCE 205"])
    assert separate.shared_term is None
    assert [row["term"] for _, row in separate.rows] == ["SP2026", "SP2025"]

    requested_term = await stats(term="FA2025", by_instructor=True)
    assert requested_term.rows[0][1]["average_gpa"]["value"] == 3.01
    assert {
        "faculty": "Catalina Troshev",
        "average_gpa": 3.09,
        "grades": 153,
    } in requested_term.rows[0][1]["instructors"]

    faculty = await stats(faculty="Catalina Troshev")
    assert faculty.rows[0][1]["average_gpa"]["grades"] == 153
    assert parse_qs(urlsplit(faculty.rows[0][0].url).query)["faculty"] == ["Catalina Troshev"]

    section = await stats(section="2L", term="SP2026")
    (report,) = section.rows[0][1]["reports"]
    assert report["avg_gpa"] == 2.51
    assert report["section"] == "2L"
    assert "median_gpa" in report
    assert "average_gpa" not in section.rows[0][1]
    assert parse_qs(urlsplit(section.rows[0][0].url).query)["section"] == ["2L"]

    empty = await stats(term="FA2026")
    assert empty.rows[0][1]["usable_sections"] == 0
    assert "average_gpa" not in empty.rows[0][1]

    raw = await stats(term="FA2025", summary=False)
    assert raw.rows[0][1]["reports"]
    assert "average_gpa" not in raw.rows[0][1]

    async with db.begin() as session:
        conflicting = csv_row_to_grade_report({**rows[0], "avg_gpa": "1.00"})
        conflicting.course_infos = [course]
        session.add(conflicting)
    unambiguous = await stats(term="SP2026")
    assert unambiguous.rows[0][1]["average_gpa"]["value"] == 2.51
    assert unambiguous.rows[0][1]["excluded_conflicting_sections"] == 1


@pytest.mark.asyncio
async def test_natural_grade_comparison_gets_grade_tool_evidence(app, db, member, monkeypatch):
    monkeypatch.setattr(app.state, "embeddings", None)
    csv_dir = Path(__file__).parents[2] / "courses" / "csv_parsers" / "csvs"
    codes = ["ELCE 205", "MATH 251"]
    async with db.begin() as session:
        courses = {
            code: CourseInfo(code=code, title="Discrete Mathematics", aliases=[]) for code in codes
        }
        session.add_all(list(courses.values()))
        await session.flush()
        session.add_all(
            [
                CourseInfoCode(code=code, course_info_id=course.id)
                for code, course in courses.items()
            ]
        )
        for filename in ("FA2025.csv", "SP2026.csv"):
            with (csv_dir / filename).open(encoding="utf-8-sig", newline="") as stream:
                for row in csv.DictReader(stream):
                    if (course := courses.get(row["course_code"])) is not None:
                        report = csv_row_to_grade_report(row)
                        report.course_infos = [course]
                        session.add(report)

    class GradeModel:
        async def turn(self, history, *, allow_search):
            question = history[0].parts[0].text.splitlines()[0]
            single = "статистика по MATH 251" in question
            latest = "последний раз" in question
            args = {"codes": ["MATH 251"] if single else codes, "summary": True}
            exact_section = "2L" in question
            if exact_section:
                args = {"codes": ["MATH 251"], "term": "SP2026", "section": "2L"}
            if latest:
                args["term_mode"] = "latest_per_course"
            if len(history) == 1:
                assert allow_search
                return ModelReply(
                    content=types.Content(
                        role="model",
                        parts=[
                            types.Part(
                                function_call=types.FunctionCall(
                                    name=GRADE_REPORTS_TOOL_NAME,
                                    args=args,
                                )
                            )
                        ],
                    )
                )
            evidence = history[-1].parts[0].function_response.response
            assert evidence["data_scope"] == "historical_grade_reports_only"
            if exact_section:
                (math,) = evidence["courses"]
                (report,) = math["reports"]
                assert report["avg_gpa"] == 2.51 and report["section"] == "2L"
                return ModelReply(
                    json.dumps(
                        {
                            "type": "answer",
                            "answer": f"GPA: 2.51. [{math['source']}]",
                            "sources": [math["source"]],
                        }
                    )
                )
            if single:
                (math,) = evidence["courses"]
                assert math["term"] == "SP2026"
                assert math["average_gpa"]["value"] == 2.58
                return ModelReply(
                    json.dumps(
                        {
                            "type": "answer",
                            "answer": f"Средний GPA — 2.58. [{math['source']}]",
                            "sources": [math["source"]],
                        }
                    )
                )
            engineering, math = evidence["courses"]
            assert engineering["latest_grade_report_term"] == "FA2025"
            assert math["latest_grade_report_term"] == "SP2026"
            numbers = [engineering["source"], math["source"]]
            if latest:
                assert evidence["shared_term"] is None
                assert [engineering["term"], math["term"]] == ["FA2025", "SP2026"]
                return ModelReply(
                    json.dumps(
                        {
                            "type": "answer",
                            "answer": (
                                "Последнее проведение не подтверждено. "
                                f"Доступные отчёты различаются. [{numbers[0]}][{numbers[1]}]"
                            ),
                            "sources": numbers,
                        }
                    )
                )
            assert evidence["shared_term"] == "FA2025"
            assert engineering["letter_grades"]["a_or_b"] == 70
            assert engineering["letter_grades"]["total"] == 74
            assert math["letter_grades"]["a_or_b"] == 203
            assert math["letter_grades"]["total"] == 271
            return ModelReply(
                json.dumps(
                    {
                        "type": "answer",
                        "answer": (
                            "Compare both past grade distributions. "
                            f"[{numbers[0]}][{numbers[1]}]"
                        ),
                        "sources": numbers,
                    }
                )
            )

    monkeypatch.setitem(app.dependency_overrides, get_overview_model, GradeModel)
    response = await member.client.get(
        "/api/search/overview",
        params={"q": "поищи какой курс больше шансов получить хорошую оценку elce 205 or math 251"},
    )
    assert response.status_code == 200, response.text
    answer = response.json()
    assert answer["answer"]
    assert [(parse_qs(urlsplit(source["url"]).query)) for source in answer["sources"]] == [
        {"course": ["ELCE 205"], "term": ["FA2025"]},
        {"course": ["MATH 251"], "term": ["FA2025"]},
    ]

    direct = await member.client.get("/api/search/overview", params={"q": "статистика по MATH 251"})
    assert direct.status_code == 200, direct.text
    assert direct.json()["answer"].startswith("Средний GPA — 2.58.")
    assert "term=SP2026" in direct.json()["sources"][0]["url"]

    section = await member.client.get(
        "/api/search/overview", params={"q": "MATH 251, Spring 2026, секция 2L"}
    )
    assert section.status_code == 200, section.text
    assert section.json()["answer"].startswith("GPA: 2.51.")
    assert "section=2L" in section.json()["sources"][0]["url"]

    latest = await member.client.get(
        "/api/search/overview", params={"q": "дискретка последний раз когда преподавалась"}
    )
    assert latest.status_code == 200, latest.text
    assert "Последнее проведение не подтверждено" in latest.json()["answer"]
    assert [
        parse_qs(urlsplit(source["url"]).query)["term"] for source in latest.json()["sources"]
    ] == [
        ["FA2025"],
        ["SP2026"],
    ]
