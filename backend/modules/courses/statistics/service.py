import json
import re
from typing import List

import httpx
from backend.common.utils import meilisearch, response_builder
from backend.core.database.uow import UnitOfWork
from backend.modules.courses.course_info.catalog import SyllabusSection, normalize_code
from backend.modules.courses.models import CourseInfo, CourseInfoCode, GradeReport
from backend.modules.courses.models.course_info import grade_report_courses
from backend.modules.courses.statistics import schemas
from backend.modules.media.models import EntityType
from sqlalchemy import and_, case, func, or_, select

_CREDIT_ENTRY = re.compile(r"Credits:\s*([0-9]+(?:\.[0-9]+)?)", re.IGNORECASE)
_PREREQUISITE = "Pre-requisites (if applicable):"
_OTHER_REQUISITES = ("Co-requisites", "Anti-requisites", "Non-course Requirement:")


def course_catalog_metadata(sections: list[SyllabusSection]) -> tuple[float | None, str | None]:
    credits = None
    prerequisites = None
    for section in sections:
        if section.title == "ECTS and Student Workload":
            for entry in section.entries:
                if match := _CREDIT_ENTRY.fullmatch(entry.strip()):
                    credits = float(match[1])
                    break
        elif section.title == "Course Requisites":
            text = " ".join(section.entries)
            if _PREREQUISITE in text:
                requirement = text.split(_PREREQUISITE, 1)[1].strip()
                # Keep compound requirements in the syllabus so their conditions stay intact.
                simple = (
                    0 < len(requirement) <= 48
                    and text.count(_PREREQUISITE) == 1
                    and not any(label in text for label in _OTHER_REQUISITES)
                )
                prerequisites = (
                    f"Prerequisite: {requirement}" if simple else "See prerequisites in syllabus"
                )
    return credits, prerequisites


async def list_course_info(
    *, uow: UnitOfWork, page: int, size: int, keyword: str | None, sort: str = "code"
) -> schemas.ListCourseInfoResponse:
    description = CourseInfo.syllabus["descriptions"]["en"].as_string().label("description")
    sections = CourseInfo.syllabus["sections"].label("sections")
    courses = select(CourseInfo.id, CourseInfo.code, CourseInfo.title, description, sections)
    count = select(func.count()).select_from(CourseInfo)
    instructor_match = None
    if keyword := " ".join((keyword or "").split()):
        code = normalize_code(keyword) or keyword.upper()
        # EXISTS keeps a single row when several aliases match the same course.
        matching_codes = select(CourseInfoCode.course_info_id).where(
            CourseInfoCode.course_info_id == CourseInfo.id
        )
        instructor_match = and_(
            *(GradeReport.faculty.icontains(part, autoescape=True) for part in keyword.split())
        )
        matching_instructors = (
            select(grade_report_courses.c.course_info_id)
            .join(GradeReport, GradeReport.id == grade_report_courses.c.grade_report_id)
            .where(grade_report_courses.c.course_info_id == CourseInfo.id, instructor_match)
            .exists()
        )
        matches = or_(
            matching_codes.where(CourseInfoCode.code.contains(code, autoescape=True)).exists(),
            CourseInfo.title.icontains(keyword, autoescape=True),
            matching_instructors,
        )
        courses = courses.where(matches).order_by(
            matching_codes.where(CourseInfoCode.code == code).exists().desc()
        )
        count = count.where(matches)

    tiebreak = (CourseInfo.title, CourseInfo.code) if sort == "title" else (CourseInfo.code,)
    courses = courses.order_by(*tiebreak, CourseInfo.id).offset((page - 1) * size).limit(size)
    async with uow:
        session = uow.require_session()
        total = await session.scalar(count) or 0
        rows = (await session.execute(courses)).mappings().all()
        instructors: dict[int, set[str]] = {}
        if instructor_match is not None and rows:
            faculty_rows = await session.execute(
                select(grade_report_courses.c.course_info_id, GradeReport.faculty)
                .distinct()
                .join(GradeReport, GradeReport.id == grade_report_courses.c.grade_report_id)
                .where(
                    grade_report_courses.c.course_info_id.in_([row["id"] for row in rows]),
                    instructor_match,
                )
            )
            for course_id, faculty in faculty_rows:
                if faculty:
                    instructors.setdefault(course_id, set()).add(faculty)

    items = []
    for row in rows:
        credits, prerequisites = course_catalog_metadata(
            [SyllabusSection.model_validate(section) for section in row["sections"] or []]
        )
        matches = instructors.get(row["id"], set())
        instructor = sorted(matches, key=str.casefold)[0] if matches else None
        items.append(
            schemas.CourseInfoSummary.model_validate(
                {
                    **row,
                    "credits": credits,
                    "prerequisites": prerequisites,
                    "matched_instructor": instructor,
                }
            )
        )
    total_pages = response_builder.calculate_pages(count=total, size=size)
    return schemas.ListCourseInfoResponse(
        items=items,
        total=total,
        page=page,
        size=size,
        total_pages=total_pages,
        has_next=page < total_pages,
    )


async def list_grade_reports(
    *,
    uow: UnitOfWork,
    meilisearch_client: httpx.AsyncClient,
    page: int = 1,
    size: int = 20,
    keyword: str | None = None,
    terms: list[str] | None = None,
) -> schemas.ListGradeReportResponse:
    conditions = []
    selected_terms = list(dict.fromkeys(term.strip() for term in terms or [] if term.strip()))
    meili_filters = (
        [f"term IN [{', '.join(json.dumps(term) for term in selected_terms)}]"]
        if selected_terms
        else None
    )
    meili_result = None

    if selected_terms:
        conditions.append(GradeReport.term.in_(selected_terms))

    if keyword:
        meili_result = await meilisearch.get(
            client=meilisearch_client,
            storage_name=EntityType.grade_reports.value,
            keyword=keyword,
            page=page,
            size=size,
            filters=meili_filters,
        )
        grade_report_ids = [item["id"] for item in meili_result["hits"]]
        if not grade_report_ids:
            return schemas.ListGradeReportResponse(
                items=[],
                total_pages=1,
                total=0,
                page=page,
                size=size,
                has_next=False,
            )

    if keyword:
        conditions.append(GradeReport.id.in_(grade_report_ids))

    if keyword:
        order_clause = case(
            *[
                (GradeReport.id == grade_report_id, index)
                for index, grade_report_id in enumerate(grade_report_ids)
            ],
            else_=len(grade_report_ids),
        )
        stmt = select(GradeReport).where(*conditions).order_by(order_clause)
        async with uow:
            result = await uow.require_session().execute(stmt)
            grades: List[GradeReport] = list(result.scalars().all())
    else:
        page_num = max(1, page or 1)
        stmt = (
            select(GradeReport)
            .where(*conditions)
            .order_by(GradeReport.created_at.desc())
            .offset((page_num - 1) * size)
            .limit(size)
        )
        async with uow:
            session = uow.require_session()
            result = await session.execute(stmt)
            grades = list(result.scalars().all())

    if keyword:
        count = meili_result.get("estimatedTotalHits", 0)
    else:
        count_stmt = select(func.count()).select_from(GradeReport).where(*conditions)
        async with uow:
            count_result = await uow.require_session().execute(count_stmt)
            count: int = count_result.scalar() or 0

    total_pages: int = response_builder.calculate_pages(count=count, size=size)

    return schemas.ListGradeReportResponse(
        items=[schemas.BaseGradeReportSchema.model_validate(grade) for grade in grades],
        total_pages=total_pages,
        total=count,
        page=page,
        size=size,
        has_next=page < total_pages,
    )
