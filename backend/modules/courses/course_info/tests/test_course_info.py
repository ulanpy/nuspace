from pathlib import Path

import pytest
from backend.core.configs.config import config
from backend.modules.courses.course_info.catalog import (
    CourseCatalog,
    CurriculumRecord,
    Syllabus,
    SyllabusSection,
    normalize_code,
)
from backend.modules.courses.course_info.curriqunet import parse_report
from backend.modules.courses.course_info.import_catalog import Records, apply
from backend.modules.courses.csv_parsers import grade_reports
from backend.modules.courses.csv_parsers.grade_reports import dump_csv_to_database
from backend.modules.courses.csv_parsers.run_pipeline import parse_grade_text
from backend.modules.search import embeddings
from backend.tests.harness import Viewer
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker


def test_report_checks_the_code_and_extracts_plain_text():
    report = """
    <div class="report-body">
      <div><div class="querytext-result-row"><h3>MATH 161 - Calculus I</h3></div></div>
      <div>
        <h3>General Course Information</h3>
        <div class="meta-field">
          <div class="field-label">Course Description - English</div>
          <div class="field-value">Limits <b>and</b> continuity<script>ignore()</script></div>
        </div>
      </div>
    </div>
    """
    syllabus = parse_report(report, "MATH 161")
    assert syllabus.descriptions == {"en": "Limits and continuity"}
    with pytest.raises(ValueError, match="does not match"):
        parse_report(report, "MATH 162")


@pytest.mark.parametrize(
    ("source", "code"),
    [
        ("BIOL 370:", "BIOL 370"),
        ("NUR 406.1", "NUR 406.1"),
        ("NUR 406.2", "NUR 406.2"),
        ("NUR 212/L", "NUR 212/L"),
        ("NUR 213/C", "NUR 213/C"),
    ],
)
def test_grade_codes_survive_parsing_and_catalog_linking(source: str, code: str) -> None:
    assert normalize_code(source) == code
    (report,) = parse_grade_text(f"{source} Example Title 1 10 3.0 0.5 3.0 20 60 20 0 0 0 0 0 10")
    assert report["course_code"] == code
    assert report["course_title"] == "Example Title"


@pytest.mark.parametrize(
    ("source", "code"),
    [
        ("BIOL 800-0", "BIOL 800-0"),
        ("MPA-O 602II ", "MPA-O 602II"),
        ("ENG 400 СEE", "ENG 400 CEE"),
        ("ENG 400 CHME", "ENG 400 CHME"),
    ],
)
def test_curriculum_codes_preserve_course_suffixes(source: str, code: str) -> None:
    syllabus = parse_report(
        f"""
        <div class="report-body">
          <div class="querytext-result-row"><h3>{source} - Test course</h3></div>
          <div>
            <h3>General Course Information</h3>
            <div class="meta-field">
              <div class="field-label">Course Description - English</div>
              <div class="field-value">Description.</div>
            </div>
          </div>
        </div>
        """,
        code,
    )
    assert syllabus.descriptions == {"en": "Description."}


@pytest.mark.asyncio
@pytest.mark.parametrize("source", ["grades", "syllabus"])
async def test_standalone_import_embeds_course_info(
    source: str,
    db: async_sessionmaker[AsyncSession],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The CLI runs in a separate process without FastAPI's lifespan setup.
    monkeypatch.setattr(embeddings, "_index", None)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    embedded_texts = []

    async def embed(self, texts, *, task):
        assert task == "RETRIEVAL_DOCUMENT"
        embedded_texts.extend(texts)
        return [[1.0] * embeddings.DIMENSIONS for _ in texts]

    monkeypatch.setattr(embeddings.GeminiEmbedder, "embed", embed)

    if source == "grades":
        path = tmp_path / "grades.csv"
        path.write_text(
            "course_code,course_title,section,term,faculty\n"
            "MATH 251,Discrete Mathematics,01,FA2026,Test Instructor\n"
        )
        monkeypatch.setattr(grade_reports, "resolve_grades_csv_path", lambda _: path)

        async def run_import():
            await grade_reports.dump_grades_csv(path.name)

    else:
        path = tmp_path / "syllabuses.json"
        record = CurriculumRecord(
            code="MATH 251",
            title="Discrete Mathematics",
            source_url=(
                "https://nukz.curriqunet.com/DynamicReports/"
                "AllFieldsReportByEntity/2536?entityType=Course&reportId=482"
            ),
            syllabus=Syllabus(descriptions={"en": "Logic, proofs, and graph theory."}),
        )
        path.write_bytes(Records.dump_json([record]))

        async def run_import():
            await apply(path, include_grade_only=True)

    await run_import()
    await run_import()
    async with db() as session:
        rows = await session.execute(text("SELECT source FROM search_embeddings ORDER BY source"))
        assert rows.scalars().all() == ["course_info"]
    assert len(embedded_texts) == 1
    assert all("Discrete Mathematics" in item for item in embedded_texts)
    if source == "syllabus":
        assert "Logic, proofs, and graph theory." in embedded_texts[0]
    assert embeddings._index is None


@pytest.mark.asyncio
async def test_curriculum_and_grade_imports_share_one_search_result(
    app: FastAPI,
    db: async_sessionmaker[AsyncSession],
    guest: Viewer,
    tmp_path: Path,
):
    async with db.begin() as session:
        catalog = await CourseCatalog.load(session)
        await catalog.apply(
            CurriculumRecord(
                code="MATH 161",
                title="Calculus I",
                aliases=["TEST 161"],
                source_url=(
                    "https://nukz.curriqunet.com/DynamicReports/"
                    "AllFieldsReportByEntity/2536?entityType=Course&reportId=482"
                ),
                syllabus=Syllabus(
                    descriptions={"en": "Limits and continuity.", "ru": "Пределы и непрерывность."},
                    sections=[
                        SyllabusSection(title="ECTS and Student Workload", entries=["Credits: 6"]),
                        SyllabusSection(
                            title="Course Requisites",
                            entries=[
                                "Conditions of Enrollment: Pre-requisites (if applicable): MATH 101"
                            ],
                        ),
                    ],
                ),
            )
        )

    csv_data = tmp_path / "grades.csv"
    csv_data.write_text(
        "course_code,course_title,section,term,faculty\n"
        "MATH161,Calculus I,01,FA2025,First Instructor\n"
        "MATH 161/TEST 161,Calculus I,02,SP2026,Second Instructor\n"
        "MATH 161/MATH 162,Ambiguous,01,SP2026,Third Instructor\n"
        "PHYS 179,New course,01,SP2026,Fourth Instructor\n"
    )
    client = app.state.meilisearch_client
    first = await dump_csv_to_database(str(csv_data), app.state.db_manager, client)
    second = await dump_csv_to_database(str(csv_data), app.state.db_manager, client)
    assert first == {"inserted": 4, "reused": 0, "unlinked": 1, "errors": 0}
    assert second == {"inserted": 0, "reused": 4, "unlinked": 1, "errors": 0}

    search = await guest.client.get(
        "/api/search/results", params={"q": "MATH 161", "kind": "course"}
    )
    assert search.status_code == 200, search.text
    (result,) = search.json()["results"]
    assert result["title"] == "MATH 161 · Calculus I"
    assert result["url"] == "https://courses.nuspace.kz/stats?course=MATH%20161"
    assert result["snippet"]["text"] == "Limits and continuity."

    for keyword in ("math161", "TEST 161", "calcul"):
        catalog = await guest.client.get("/api/course-info/catalog", params={"keyword": keyword})
        assert catalog.status_code == 200, catalog.text
        (summary,) = catalog.json()["items"]
        assert summary == {
            "id": summary["id"],
            "code": "MATH 161",
            "title": "Calculus I",
            "description": "Limits and continuity.",
            "credits": 6,
            "prerequisites": "Prerequisite: MATH 101",
            "matched_instructor": None,
        }
        assert catalog.json()["total"] == 1

    instructor_search = await guest.client.get(
        "/api/course-info/catalog", params={"keyword": "instructor first"}
    )
    assert instructor_search.status_code == 200, instructor_search.text
    (instructor_course,) = instructor_search.json()["items"]
    assert instructor_course["code"] == "MATH 161"
    assert instructor_course["matched_instructor"] == "First Instructor"

    first_page = await guest.client.get("/api/course-info/catalog", params={"size": 1})
    assert first_page.status_code == 200, first_page.text
    assert first_page.json()["has_next"] is True
    assert first_page.json()["total"] == 2
    second_page = await guest.client.get("/api/course-info/catalog", params={"size": 1, "page": 2})
    assert second_page.status_code == 200, second_page.text
    assert second_page.json()["has_next"] is False
    assert second_page.json()["items"][0]["code"] == "PHYS 179"
    assert second_page.json()["items"][0]["description"] is None

    by_title = await guest.client.get("/api/course-info/catalog", params={"sort": "title"})
    assert by_title.status_code == 200, by_title.text
    titles = [item["title"] for item in by_title.json()["items"]]
    assert titles == sorted(titles)
    invalid = await guest.client.get("/api/course-info/catalog", params={"sort": "popular"})
    assert invalid.status_code == 422

    detail = await guest.client.get("/api/course-info", params={"code": "TEST 161"})
    assert detail.status_code == 200, detail.text
    assert detail.json()["code"] == "MATH 161"
    assert detail.json()["credits"] == 6
    assert {report["term"] for report in detail.json()["grade_reports"]} == {"FA2025", "SP2026"}
    assert len(detail.json()["grade_reports"]) == 2

    grade_only = await guest.client.get("/api/course-info", params={"code": "PHYS 179"})
    assert grade_only.status_code == 200, grade_only.text
    assert grade_only.json()["syllabus"] is None
    assert grade_only.json()["credits"] is None
    assert len(grade_only.json()["grade_reports"]) == 1


@pytest.mark.asyncio
async def test_verified_joint_section_shares_a_report_without_merging_courses(
    app: FastAPI, guest: Viewer, tmp_path: Path
):
    csv_data = tmp_path / "joint.csv"
    csv_data.write_text(
        "course_code,course_title,section,term,faculty\n"
        "SOC 214/ANT 214,Qualitative Methods,1S,FA2023,Philipp Schroeder\n"
        "SOC 214/ANT 214,Different term,1S,FA2027,Philipp Schroeder\n"
        "SOC 214/ANT 214,Different section,99S,FA2023,Philipp Schroeder\n"
        "SOC 214/ANT 214,Different instructor,1S,FA2023,Another instructor\n"
        "NUR 212/L,Foundations of Nursing Practice II,1L,SP2025,First Instructor\n"
        "NUR 213/C,Medical-Surgical Nursing I: Clinical,1ClinPract,SP2025,Second Instructor\n"
    )
    manager = app.state.db_manager
    client = app.state.meilisearch_client
    assert await dump_csv_to_database(str(csv_data), manager, client) == {
        "inserted": 6,
        "reused": 0,
        "unlinked": 3,
        "errors": 0,
    }
    assert await dump_csv_to_database(str(csv_data), manager, client) == {
        "inserted": 0,
        "reused": 6,
        "unlinked": 3,
        "errors": 0,
    }

    reports = []
    for code in ("ANT 214", "SOC 214", "NUR 212/L", "NUR 213/C"):
        detail = await guest.client.get("/api/course-info", params={"code": code})
        assert detail.status_code == 200, detail.text
        assert detail.json()["code"] == code
        assert detail.json()["aliases"] == []
        (report,) = detail.json()["grade_reports"]
        reports.append(report)

    assert reports[0]["id"] == reports[1]["id"]
    assert reports[0]["joint_course_codes"] == ["ANT 214", "SOC 214"]
    assert reports[2]["joint_course_codes"] == reports[3]["joint_course_codes"] == []
    # The schedule lists a cross-listed course under both names at once.
    for code, first in (("SOC 214/ANT 214", "SOC 214"), ("ANT 214/SOC 214", "ANT 214")):
        detail = await guest.client.get("/api/course-info", params={"code": code})
        assert detail.json()["code"] == first
    for incomplete_code in ("NUR 212", "NUR 213"):
        missing = await guest.client.get("/api/course-info", params={"code": incomplete_code})
        assert missing.status_code == 404
