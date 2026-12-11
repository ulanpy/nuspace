"""Typed course statistics evidence for the AI Overview tool loop."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Annotated, Any, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.common.canonical import course_info
from backend.common.service_origin import Service
from backend.modules.courses.course_info.catalog import normalize_code
from backend.modules.courses.models import CourseInfo, CourseInfoCode, GradeReport
from backend.modules.courses.statistics.course_reports import (
    available_grade_terms,
    course_grade_reports,
    grade_section_key,
    letter_distribution,
    unique_grade_sections,
    weighted_gpa,
)
from backend.modules.courses.statistics.schemas import BaseGradeReportSchema
from backend.modules.search.schemas import SearchKind, SearchResult

GRADE_REPORTS_TOOL_NAME = "get_course_grade_reports"
REPORT_LIMIT = 5


class GradeReportsQuery(BaseModel, str_strip_whitespace=True, extra="forbid"):
    codes: list[Annotated[str, StringConstraints(min_length=1, max_length=128)]] = Field(
        min_length=1, max_length=4
    )
    term: str | None = Field(
        default=None,
        pattern=r"^(FA|SP|SU)20[0-9]{2}$",
        description="Optional semester such as FA2025. Omit for the latest common term.",
    )
    term_mode: Literal["latest_common", "latest_per_course"] = Field(
        default="latest_common",
        description=(
            "Compare grades in the latest common reporting term, or use each course's latest "
            "available grade report independently. An explicit term overrides this mode."
        ),
    )
    faculty: str | None = Field(
        default=None, min_length=2, max_length=128, description="Instructor name or unique surname."
    )
    section: str | None = Field(
        default=None, min_length=1, max_length=64, description="An exact section code such as 2L."
    )
    summary: bool = Field(default=False, description="Aggregate across sections when requested.")
    page: int = Field(default=1, ge=1, description="Page of saved reports in non-summary mode.")
    by_instructor: bool = Field(
        default=False, description="Include average GPA and sample size by instructor."
    )


@dataclass(frozen=True)
class GradeReportsResult:
    rows: list[tuple[SearchResult, dict[str, Any]]]
    missing_codes: list[str]
    shared_term: str | None


def _name_key(name: str) -> str:
    return "".join(char for char in name.casefold() if char.isalnum())


def _instructor_gpas(reports: Sequence[GradeReport]) -> list[dict[str, Any]]:
    groups: dict[str, list[GradeReport]] = {}
    for report in reports:
        if report.faculty:
            groups.setdefault(_name_key(report.faculty), []).append(report)
    result = []
    for group in groups.values():
        sections, _ = unique_grade_sections(group)
        if gpa := weighted_gpa(sections):
            result.append(
                {
                    "faculty": group[0].faculty,
                    "average_gpa": float(round(gpa.value, 2)),
                    "grades": gpa.grades_count,
                }
            )
    return sorted(result, key=lambda row: (-row["average_gpa"], row["faculty"] or ""))


async def load_grade_reports(
    session: AsyncSession, request: GradeReportsQuery, origin_for: Callable[[Service], str]
) -> GradeReportsResult:
    codes = list(
        dict.fromkeys(normalize_code(code) or code.strip()[:128] for code in request.codes)
    )
    matches = await session.execute(
        select(CourseInfoCode.code, CourseInfo)
        .join(CourseInfo, CourseInfo.id == CourseInfoCode.course_info_id)
        .where(CourseInfoCode.code.in_(codes))
    )
    by_code = dict(matches.all())
    courses = {by_code[code].id: by_code[code] for code in codes if code in by_code}
    reports = {course_id: await course_grade_reports(session, course_id) for course_id in courses}
    faculty_matches: dict[int, set[str]] = {}
    faculty_key = _name_key(request.faculty) if request.faculty else None
    for course_id, rows in reports.items():
        if request.section:
            rows = [row for row in rows if grade_section_key(row)[1] == request.section.upper()]
        if request.faculty:
            candidates = {
                _name_key(row.faculty)
                for row in rows
                if row.faculty
                and (not request.term or row.term == request.term)
                and faculty_key
                and faculty_key in _name_key(row.faculty)
            }
            faculty_matches[course_id] = candidates
            rows = (
                [row for row in rows if row.faculty and _name_key(row.faculty) in candidates]
                if len(candidates) == 1
                else []
            )
        reports[course_id] = rows
    terms = {course_id: available_grade_terms(rows) for course_id, rows in reports.items()}
    shared_term = None
    if len(terms) > 1:
        shared = set.intersection(*(set(course_terms) for course_terms in terms.values()))
        if request.term:
            shared_term = request.term if request.term in shared else None
        elif request.term_mode == "latest_common":
            shared_term = next(
                (term for term in next(iter(terms.values())) if term in shared), None
            )

    evidence = []
    for course_id, course in courses.items():
        term = request.term or shared_term or next(iter(terms[course_id]), None)
        scope = [
            report for report in reports[course_id] if term is not None and report.term == term
        ]
        faculty = scope[0].faculty if request.faculty and scope else None
        section = scope[0].section if request.section and scope else request.section
        location = course_info(course.code, term=term, faculty=faculty, section=section)
        origin = origin_for(location.service)
        source = SearchResult(
            id=f"course_info:{course_id}",
            kind=SearchKind.course,
            title=f"{course.code} · {course.title} · Grade statistics",
            url=location.url(origin),
            host=urlsplit(origin).netloc,
            path=location.path.lstrip("/"),
        )
        data: dict[str, Any] = {
            "course_code": course.code,
            "term": term,
            "latest_grade_report_term": next(iter(terms[course_id]), None),
        }
        if request.faculty:
            data["faculty"] = faculty
            if len(faculty_matches[course_id]) != 1:
                data["faculty_match"] = "ambiguous" if faculty_matches[course_id] else "not_found"
        if request.section:
            data["section"] = section
        if request.section or not request.summary:
            offset = (request.page - 1) * REPORT_LIMIT
            data["reports"] = [
                BaseGradeReportSchema.model_validate(report).model_dump(
                    mode="json", exclude={"created_at", "updated_at"}
                )
                for report in scope[offset : offset + REPORT_LIMIT]
            ]
            data["next_page"] = request.page + 1 if offset + REPORT_LIMIT < len(scope) else None
            evidence.append((source, data))
            continue
        rows, excluded = unique_grade_sections(scope)
        gpa, letters = weighted_gpa(rows), letter_distribution(rows)
        data["usable_sections"] = len(rows)
        data["excluded_conflicting_sections"] = excluded
        if gpa:
            data["average_gpa"] = {
                "value": float(round(gpa.value, 2)),
                "grades": gpa.grades_count,
                "sections": gpa.report_count,
            }
        if letters:
            a_or_b = letters.counts["A"] + letters.counts["B"]
            data["letter_grades"] = {
                "counts": letters.counts,
                "total": letters.total,
                "sections": letters.report_count,
                "a_or_b": a_or_b,
                "a_or_b_percent": round(100 * a_or_b / letters.total, 1),
            }
        if request.by_instructor:
            safe_sections = {grade_section_key(row) for row in rows}
            instructors = _instructor_gpas(
                [row for row in scope if grade_section_key(row) in safe_sections]
            )
            data["instructors"] = instructors[:20]
            data["instructors_truncated"] = len(instructors) > 20
        evidence.append((source, data))
    return GradeReportsResult(
        evidence, [code for code in codes if code not in by_code], shared_term
    )
