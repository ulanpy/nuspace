from typing import Annotated, List

from backend.modules.auth.dependencies import get_creds_or_401, get_creds_or_guest
from backend.modules.courses.planner.dependencies import (
    get_planner_catalog_search_service,
    get_planner_service,
)
from backend.modules.courses.planner.schemas import (
    PlannerAutoBuildResponse,
    PlannerCourseAddRequest,
    PlannerCourseResponse,
    PlannerCourseSearchResponse,
    PlannerRefreshPreview,
    PlannerRefreshResponse,
    PlannerResetRequest,
    PlannerScheduleCreateRequest,
    PlannerScheduleDuplicateRequest,
    PlannerScheduleListResponse,
    PlannerScheduleResponse,
    PlannerScheduleSummary,
    PlannerScheduleUpdateRequest,
    PlannerSectionResponse,
    PlannerSectionSelectionRequest,
)
from backend.modules.courses.planner.service import PlannerCatalogSearchService, PlannerService
from backend.modules.courses.registrar.schedule_status import read_schedule_sync_status
from backend.modules.courses.registrar.schemas import ScheduleSyncStatus, SemesterOption
from fastapi import APIRouter, Depends, HTTPException, Query, Request

router = APIRouter(prefix="/planner", tags=["Schedule Planner"])


@router.get(
    "/semesters",
    response_model=List[SemesterOption],
    summary="List current registrar semester",
)
async def list_semesters(
    _user: Annotated[tuple[dict, dict], Depends(get_creds_or_guest)],
    request: Request,
) -> List[SemesterOption]:
    # This endpoint is a cached registrar metadata read; constructing a
    # PlannerService/UoW for it only adds request lifecycle overhead.
    return [request.app.state.active_registrar_semester]


@router.get("/schedule-sync-status", summary="Get Registrar schedule freshness")
async def get_schedule_sync_status(
    request: Request,
    _user: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    term: Annotated[str | None, Query(pattern=r"^[0-9]+$", max_length=12)] = None,
) -> ScheduleSyncStatus:
    state = request.app.state
    active_term = state.active_registrar_semester
    active_term_id = active_term.value if active_term is not None else None
    return await read_schedule_sync_status(
        term=term or active_term_id,
        active_term=active_term_id,
        local_snapshot=state.config.IS_DEBUG,
        meilisearch=state.meilisearch_client,
        storage_client=state.storage_client,
        bucket_name=state.config.BUCKET_NAME,
        redis=state.redis,
    )


@router.get(
    "/schedules",
    response_model=PlannerScheduleListResponse,
    summary="List planner schedule variants for the authenticated student",
)
async def list_planner_schedules(
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    service: PlannerService = Depends(get_planner_service),
) -> PlannerScheduleListResponse:
    student_sub = principals[0]["sub"]
    return await service.list_schedules(student_sub)


@router.post(
    "/schedules",
    response_model=PlannerScheduleSummary,
    status_code=201,
    summary="Create a new planner schedule variant",
)
async def create_planner_schedule(
    payload: PlannerScheduleCreateRequest,
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    service: PlannerService = Depends(get_planner_service),
) -> PlannerScheduleSummary:
    student_sub = principals[0]["sub"]
    return await service.create_schedule_variant(student_sub=student_sub, payload=payload)


@router.post(
    "/schedules/{schedule_id}/duplicate",
    response_model=PlannerScheduleSummary,
    status_code=201,
    summary="Duplicate a planner schedule variant",
)
async def duplicate_planner_schedule(
    schedule_id: int,
    payload: PlannerScheduleDuplicateRequest,
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    service: PlannerService = Depends(get_planner_service),
) -> PlannerScheduleSummary:
    student_sub = principals[0]["sub"]
    return await service.duplicate_schedule_variant(
        student_sub=student_sub,
        schedule_id=schedule_id,
        payload=payload,
    )


@router.patch(
    "/schedules/{schedule_id}",
    response_model=PlannerScheduleSummary,
    summary="Rename a planner schedule variant",
)
async def update_planner_schedule(
    schedule_id: int,
    payload: PlannerScheduleUpdateRequest,
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    service: PlannerService = Depends(get_planner_service),
) -> PlannerScheduleSummary:
    student_sub = principals[0]["sub"]
    return await service.update_schedule_variant(
        student_sub=student_sub,
        schedule_id=schedule_id,
        payload=payload,
    )


@router.delete(
    "/schedules/{schedule_id}",
    status_code=204,
    summary="Delete a planner schedule variant",
)
async def delete_planner_schedule(
    schedule_id: int,
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    service: PlannerService = Depends(get_planner_service),
) -> None:
    student_sub = principals[0]["sub"]
    await service.delete_schedule_variant(student_sub=student_sub, schedule_id=schedule_id)


@router.get(
    "/courses/search",
    response_model=PlannerCourseSearchResponse,
    summary="Search registrar courses for planner use",
)
async def search_courses_for_planner(
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    term_value: str = Query(..., min_length=1),
    course_code: str | None = Query(None, min_length=1),
    page: int = Query(1, ge=1),
    size: int = Query(5, ge=1, le=20),
    service: PlannerCatalogSearchService = Depends(get_planner_catalog_search_service),
) -> PlannerCourseSearchResponse:
    _ = principals
    return await service.search_courses(
        term_value=term_value,
        course_code=course_code,
        size=size,
        page=page,
    )


@router.get(
    "/courses/refresh-preview",
    response_model=PlannerRefreshPreview,
    summary="Preview schedule updates without changing the plan",
)
async def preview_refresh(
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    schedule_id: int | None = Query(None),
    service: PlannerService = Depends(get_planner_service),
) -> PlannerRefreshPreview:
    return await service.preview_refresh(student_sub=principals[0]["sub"], schedule_id=schedule_id)


@router.post(
    "/courses/refresh",
    response_model=PlannerRefreshResponse,
    summary="Deprecated automatic schedule refresh",
)
async def refresh_all_courses(
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    schedule_id: int | None = Query(None),
    service: PlannerService = Depends(get_planner_service),
) -> PlannerRefreshResponse:
    raise HTTPException(status_code=410, detail="Reload Schedule Builder to review updates")


@router.post(
    "/courses/apply-updates",
    response_model=PlannerRefreshResponse,
    summary="Apply schedule updates after user confirmation",
)
async def apply_schedule_updates(
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    schedule_id: int | None = Query(None),
    service: PlannerService = Depends(get_planner_service),
) -> PlannerRefreshResponse:
    student_sub = principals[0]["sub"]
    return await service.refresh_all_courses(student_sub=student_sub, schedule_id=schedule_id)


@router.get(
    "",
    response_model=PlannerScheduleResponse,
    summary="Get planner schedule for the authenticated student",
)
async def get_planner_schedule(
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    schedule_id: int | None = Query(None),
    service: PlannerService = Depends(get_planner_service),
) -> PlannerScheduleResponse:
    student_sub = principals[0]["sub"]
    return await service.get_schedule(student_sub, schedule_id=schedule_id)


@router.post(
    "/courses",
    response_model=PlannerCourseResponse,
    summary="Add a course to planner schedule",
)
async def add_course(
    payload: PlannerCourseAddRequest,
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    schedule_id: int | None = Query(None),
    service: PlannerService = Depends(get_planner_service),
) -> PlannerCourseResponse:
    student_sub = principals[0]["sub"]
    return await service.add_course(
        student_sub=student_sub,
        payload=payload,
        schedule_id=schedule_id,
    )


@router.delete(
    "/courses/{course_id}",
    status_code=204,
    summary="Remove a course from planner",
)
async def remove_course(
    course_id: int,
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    service: PlannerService = Depends(get_planner_service),
) -> None:
    student_sub = principals[0]["sub"]
    await service.remove_course(student_sub=student_sub, course_id=course_id)


@router.get(
    "/courses/{course_id}/sections",
    response_model=List[PlannerSectionResponse],
    summary="Fetch registrar sections for a planner course",
)
async def get_sections(
    course_id: int,
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    service: PlannerService = Depends(get_planner_service),
    refresh: bool = Query(False, description="Force refresh from registrar"),
) -> List[PlannerSectionResponse]:
    student_sub = principals[0]["sub"]
    return await service.fetch_course_sections_for_student(
        student_sub=student_sub,
        course_id=course_id,
        refresh=refresh,
    )


@router.post(
    "/courses/{course_id}/sections/select",
    response_model=PlannerCourseResponse,
    summary="Select preferred sections for a course",
)
async def select_sections(
    course_id: int,
    payload: PlannerSectionSelectionRequest,
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    service: PlannerService = Depends(get_planner_service),
) -> PlannerCourseResponse:
    student_sub = principals[0]["sub"]
    return await service.select_sections_for_student(
        student_sub=student_sub,
        course_id=course_id,
        section_ids=payload.section_ids,
    )


@router.post(
    "/autobuild",
    response_model=PlannerAutoBuildResponse,
    summary="Automatically build schedule",
)
async def auto_build(
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    schedule_id: int | None = Query(None),
    service: PlannerService = Depends(get_planner_service),
) -> PlannerAutoBuildResponse:
    student_sub = principals[0]["sub"]
    return await service.auto_build_schedule(student_sub=student_sub, schedule_id=schedule_id)


@router.post(
    "/reset",
    status_code=204,
    summary="Reset planner data for the student",
)
async def reset_planner(
    payload: PlannerResetRequest,
    principals: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    schedule_id: int | None = Query(None),
    service: PlannerService = Depends(get_planner_service),
) -> None:
    student_sub = principals[0]["sub"]
    await service.reset(
        student_sub=student_sub,
        term_value=payload.term_value,
        schedule_id=schedule_id,
    )
