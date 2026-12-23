from typing import Annotated, List, Literal

from backend.common.dependencies import get_uow
from backend.core.database.uow import UnitOfWork
from backend.modules.auth.dependencies import get_creds_or_guest
from backend.modules.courses.course_info.catalog import Syllabus, normalize_code, report_codes
from backend.modules.courses.models import CourseInfo, CourseInfoCode, GradeReport
from backend.modules.courses.statistics import schemas
from backend.modules.courses.statistics.course_reports import course_grade_reports
from backend.modules.courses.statistics.service import (
    course_catalog_metadata,
    list_course_info,
    list_grade_reports,
)
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select

router = APIRouter(tags=["Course Statistics"])


@router.get("/course-info/catalog", response_model=schemas.ListCourseInfoResponse)
async def get_course_info_catalog(
    _user: Annotated[tuple[dict, dict], Depends(get_creds_or_guest)],
    keyword: Annotated[str | None, Query(max_length=256)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
    sort: Annotated[Literal["code", "title"], Query()] = "code",
    uow: UnitOfWork = Depends(get_uow),
) -> schemas.ListCourseInfoResponse:
    """Browse canonical course identities by title, code, or verified alias."""
    return await list_course_info(uow=uow, page=page, size=size, keyword=keyword, sort=sort)


@router.get("/course-info", response_model=schemas.CourseInfoResponse)
async def get_course_info(
    code: str,
    _user: Annotated[tuple[dict, dict], Depends(get_creds_or_guest)],
    uow: UnitOfWork = Depends(get_uow),
) -> schemas.CourseInfoResponse:
    async with uow:
        session = uow.require_session()
        course = await session.scalar(
            select(CourseInfo)
            .join(CourseInfoCode, CourseInfoCode.course_info_id == CourseInfo.id)
            .where(CourseInfoCode.code.in_(report_codes(code)))
            # The schedule cross-lists as "WCS 210/ASC 200"; the first name leads.
            .order_by(CourseInfoCode.code != normalize_code(code.split("/")[0]))
            .limit(1)
        )
        if course is None:
            raise HTTPException(status_code=404, detail="Course not found")
        syllabus = Syllabus.model_validate(course.syllabus) if course.syllabus else None
        credits, _ = course_catalog_metadata(syllabus.sections if syllabus else [])
        reports = await course_grade_reports(session, course.id, include_joint_courses=True)
        return schemas.CourseInfoResponse(
            code=course.code,
            title=course.title,
            aliases=course.aliases,
            credits=credits,
            syllabus=syllabus,
            source_url=course.source_url,
            grade_reports=[
                schemas.CourseInfoGradeReportSchema.model_validate(row) for row in reports
            ],
        )


@router.get("/grades/terms", response_model=schemas.ListGradeTermsResponse)
async def list_grade_terms(
    _user: Annotated[tuple[dict, dict], Depends(get_creds_or_guest)],
    uow: UnitOfWork = Depends(get_uow),
) -> schemas.ListGradeTermsResponse:
    """
    Returns distinct grade report terms (e.g., FA2024, SP2025) for filtering.
    """

    stmt = select(GradeReport.term).distinct().order_by(GradeReport.term.desc())
    async with uow:
        result = await uow.require_session().execute(stmt)
        terms: List[str] = list(result.scalars().all())

    # Remove null/empty terms that may exist in legacy data
    filtered_terms = [term for term in terms if term]
    return schemas.ListGradeTermsResponse(terms=filtered_terms)


@router.get("/grades", response_model=schemas.ListGradeReportResponse)
async def get_grades(
    request: Request,
    _user: Annotated[tuple[dict, dict], Depends(get_creds_or_guest)],
    size: int = Query(20, ge=1, le=100),
    page: int = 1,
    keyword: str | None = Query(
        default=None, description="Search keyword for course code or course title"
    ),
    term: list[str] | None = Query(
        default=None,
        description=(
            "Filter by one or more semester/term codes. Repeat the parameter, "
            "e.g. ?term=FA2024&term=SP2025."
        ),
    ),
    uow: UnitOfWork = Depends(get_uow),
) -> schemas.ListGradeReportResponse:
    """
    Retrieves a paginated list of grade reports statistics with optional keyword search.

    **Access Policy:**
    - Anyone can view grade reports

    **Parameters:**
    - `size`: Number of grade reports per page (default: 20, max: 100)
    - `page`: Page number to retrieve (default: 1)
    - `keyword`: Search term for course code or course title (optional)
    - `term`: Filter results by one or more semester/term codes (optional)

    **Returns:**
    - List of grade reports and pagination info

    **Notes:**
    - When `keyword` is provided, results are ranked by Meilisearch and ordering is preserved
    - When no `keyword` is provided, results are ordered by `created_at` (newest first)
    - Returns an empty list if no results match the search
    """

    return await list_grade_reports(
        uow=uow,
        meilisearch_client=request.app.state.meilisearch_client,
        page=page,
        size=size,
        keyword=keyword,
        terms=term,
    )
