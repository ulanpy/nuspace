from __future__ import annotations

from typing import Annotated

from backend.common.dependencies import get_uow
from backend.core.configs.config import config
from backend.core.database.uow import UnitOfWork
from backend.modules.auth.dependencies import get_creds_or_401
from backend.modules.courses.degree_audit.dependencies import (
    get_degree_audit_job_service,
    get_degree_audit_service,
    require_admin,
    verify_degree_audit_worker_token,
)
from backend.modules.courses.degree_audit.jobs import DegreeAuditJobService
from backend.modules.courses.degree_audit.schemas import (
    AuditRequestPDF,
    AuditRequestRegistrar,
    AuditResponse,
    CatalogResponse,
    DegreeAuditJobResponse,
    DegreeAuditProgramAdmin,
    DegreeRequirement,
    DegreeRequirementAdmin,
    DegreeRequirementUpsert,
    DegreeSpecialRequirementAdmin,
    DegreeSpecialRequirementUpsert,
    ProgramCreateResult,
    ProgramUpsert,
    YearCreateResult,
    YearUpsert,
)
from backend.modules.courses.degree_audit.service import DegreeAuditService
from fastapi import APIRouter, Depends, Query, status

router = APIRouter(prefix="/degree-audit", tags=["Degree Audit"])


@router.get(
    "/catalog",
    response_model=CatalogResponse,
    summary="List available admission years and majors for degree audit",
)
async def list_catalog(
    _creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> CatalogResponse:
    return await service.list_catalog(uow)


@router.post(
    "/audit/registrar",
    response_model=AuditResponse,
    summary="Run degree audit using registrar transcript (no file upload)",
    status_code=status.HTTP_200_OK,
)
async def audit_from_registrar(
    payload: AuditRequestRegistrar,
    _creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> AuditResponse:
    return await service.audit_with_registrar(
        year=payload.year,
        majors=payload.majors,
        minors=payload.minors,
        username=(_creds[0]["email"].split("@")[0] if not config.IS_DEBUG else "bauyrzhan.kizatov"),
        password=payload.password,
        student_sub=_creds[1]["sub"],
        uow=uow,
        tc_mappings=payload.tc_mappings,
    )


@router.post(
    "/audit/pdf",
    response_model=AuditResponse,
    summary="Run degree audit using PDF file",
    status_code=status.HTTP_200_OK,
)
async def audit_from_pdf(
    payload: AuditRequestPDF,
    _creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> AuditResponse:
    return await service.audit_with_pdf(
        year=payload.year,
        majors=payload.majors,
        minors=payload.minors,
        pdf_file=payload.pdf_file,
        student_sub=_creds[1]["sub"],
        uow=uow,
        tc_mappings=payload.tc_mappings,
    )


@router.post(
    "/jobs/registrar",
    response_model=DegreeAuditJobResponse,
    summary="Queue degree audit using registrar transcript",
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_registrar_audit_job(
    payload: AuditRequestRegistrar,
    creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditJobService = Depends(get_degree_audit_job_service),
) -> DegreeAuditJobResponse:
    username = creds[0]["email"].split("@")[0] if not config.IS_DEBUG else "bauyrzhan.kizatov"
    return await service.create_registrar_job(
        student_sub=creds[1]["sub"],
        username=username,
        payload=payload,
        uow=uow,
    )


@router.post(
    "/jobs/pdf",
    response_model=DegreeAuditJobResponse,
    summary="Queue degree audit using an uploaded transcript PDF",
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_pdf_audit_job(
    payload: AuditRequestPDF,
    creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditJobService = Depends(get_degree_audit_job_service),
) -> DegreeAuditJobResponse:
    return await service.create_pdf_job(
        student_sub=creds[1]["sub"],
        payload=payload,
        uow=uow,
    )


@router.get(
    "/jobs/{job_id}",
    response_model=DegreeAuditJobResponse,
    summary="Get asynchronous degree audit job status",
)
async def get_degree_audit_job(
    job_id: str,
    creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditJobService = Depends(get_degree_audit_job_service),
) -> DegreeAuditJobResponse:
    return await service.get_job(
        student_sub=creds[1]["sub"],
        job_id=job_id,
        uow=uow,
    )


@router.get(
    "/jobs/{job_id}/result",
    response_model=AuditResponse,
    summary="Get the result of a completed asynchronous degree audit job",
)
async def get_degree_audit_job_result(
    job_id: str,
    creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditJobService = Depends(get_degree_audit_job_service),
) -> AuditResponse:
    return await service.get_job_result(
        student_sub=creds[1]["sub"],
        job_id=job_id,
        uow=uow,
    )


@router.post(
    "/internal/jobs/{job_id}/started",
    response_model=DegreeAuditJobResponse,
    summary="Internal: worker started an audit job",
    include_in_schema=False,
)
async def degree_audit_job_started(
    job_id: str,
    _claims: Annotated[dict, Depends(verify_degree_audit_worker_token)],
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditJobService = Depends(get_degree_audit_job_service),
) -> DegreeAuditJobResponse:
    return await service.mark_started(job_id=job_id, uow=uow)


@router.post(
    "/internal/jobs/{job_id}/complete",
    response_model=DegreeAuditJobResponse,
    summary="Internal: worker completed an audit job",
    include_in_schema=False,
)
async def degree_audit_job_complete(
    job_id: str,
    _claims: Annotated[dict, Depends(verify_degree_audit_worker_token)],
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditJobService = Depends(get_degree_audit_job_service),
) -> DegreeAuditJobResponse:
    return await service.complete_job(job_id=job_id, uow=uow)


@router.get(
    "/requirements",
    response_model=list[DegreeRequirement],
    summary="Get degree requirements for a specific year and major",
)
async def get_degree_requirements(
    year: str,
    name: str,
    type: str = "major",
    _creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> list[DegreeRequirement]:
    return await service.get_requirements(year=year, name=name, type=type, uow=uow)


@router.get(
    "/result",
    response_model=AuditResponse | None,
    summary="Get cached degree audit result for current user",
)
async def get_cached_result(
    year: str | None = None,
    major: str | None = None,
    majors: Annotated[list[str] | None, Query()] = None,
    minors: Annotated[list[str] | None, Query()] = None,
    _creds: Annotated[tuple[dict, dict], Depends(get_creds_or_401)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> AuditResponse | None:
    return await service.get_cached_result(
        student_sub=_creds[1]["sub"],
        uow=uow,
        year=year,
        major=major,
        majors=majors,
        minors=minors,
    )


# --- Admin CRUD (requirements) -----------------------------------------------


@router.get(
    "/admin/requirements",
    response_model=list[DegreeRequirementAdmin],
    summary="Admin: list degree-audit requirements",
)
async def admin_list_requirements(
    program_type: str,
    program_name: str | None = None,
    year: str | None = None,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> list[DegreeRequirementAdmin]:
    return await service.admin_list_requirements(
        uow, program_type=program_type, program_name=program_name, year=year
    )


@router.get(
    "/admin/requirements/{requirement_id}",
    response_model=DegreeRequirementAdmin,
    summary="Admin: get one degree-audit requirement",
)
async def admin_get_requirement(
    requirement_id: int,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> DegreeRequirementAdmin:
    return await service.admin_get_requirement(uow, id=requirement_id)


@router.post(
    "/admin/requirements",
    response_model=DegreeRequirementAdmin,
    status_code=status.HTTP_201_CREATED,
    summary="Admin: create a degree-audit requirement",
)
async def admin_create_requirement(
    payload: DegreeRequirementUpsert,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> DegreeRequirementAdmin:
    return await service.admin_upsert_requirement(uow, payload=payload)


@router.put(
    "/admin/requirements/{requirement_id}",
    response_model=DegreeRequirementAdmin,
    summary="Admin: update a degree-audit requirement",
)
async def admin_update_requirement(
    requirement_id: int,
    payload: DegreeRequirementUpsert,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> DegreeRequirementAdmin:
    return await service.admin_upsert_requirement(uow, payload=payload, id=requirement_id)


@router.delete(
    "/admin/requirements/{requirement_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Admin: delete a degree-audit requirement",
)
async def admin_delete_requirement(
    requirement_id: int,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> None:
    await service.admin_delete_requirement(uow, id=requirement_id)


# --- Admin CRUD (special pools) ----------------------------------------------


@router.get(
    "/admin/special",
    response_model=list[DegreeSpecialRequirementAdmin],
    summary="Admin: list special requirement pools",
)
async def admin_list_special(
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> list[DegreeSpecialRequirementAdmin]:
    return await service.admin_list_special(uow)


@router.post(
    "/admin/special",
    response_model=DegreeSpecialRequirementAdmin,
    status_code=status.HTTP_201_CREATED,
    summary="Admin: create a special requirement pool",
)
async def admin_create_special(
    payload: DegreeSpecialRequirementUpsert,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> DegreeSpecialRequirementAdmin:
    return await service.admin_upsert_special(uow, payload=payload)


@router.put(
    "/admin/special/{special_id}",
    response_model=DegreeSpecialRequirementAdmin,
    summary="Admin: update a special requirement pool",
)
async def admin_update_special(
    special_id: int,
    payload: DegreeSpecialRequirementUpsert,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> DegreeSpecialRequirementAdmin:
    return await service.admin_upsert_special(uow, payload=payload, id=special_id)


@router.delete(
    "/admin/special/{special_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Admin: delete a special requirement pool",
)
async def admin_delete_special(
    special_id: int,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> None:
    await service.admin_delete_special(uow, id=special_id)


# --- Admin CRUD (years and programs) -----------------------------------------


@router.get(
    "/admin/years",
    response_model=list[str],
    summary="Admin: list admission years",
)
async def admin_list_years(
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> list[str]:
    return await service.admin_list_years(uow)


@router.post(
    "/admin/years",
    response_model=YearCreateResult,
    status_code=status.HTTP_201_CREATED,
    summary="Admin: create an admission year (optionally copy a previous year)",
)
async def admin_create_year(
    payload: YearUpsert,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> YearCreateResult:
    return await service.admin_create_year(uow, payload=payload)


@router.delete(
    "/admin/years/{year}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Admin: delete an admission year and its majors",
)
async def admin_delete_year(
    year: str,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> None:
    await service.admin_delete_year(uow, year=year)


@router.get(
    "/admin/programs",
    response_model=list[DegreeAuditProgramAdmin],
    summary="Admin: list degree programs (majors and minors)",
)
async def admin_list_programs(
    program_type: str | None = None,
    year: str | None = None,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> list[DegreeAuditProgramAdmin]:
    return await service.admin_list_programs(uow, program_type=program_type, year=year)


@router.post(
    "/admin/programs",
    response_model=ProgramCreateResult,
    status_code=status.HTTP_201_CREATED,
    summary="Admin: create a major or minor (optionally copy an existing one)",
)
async def admin_create_program(
    payload: ProgramUpsert,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> ProgramCreateResult:
    return await service.admin_create_program(uow, payload=payload)


@router.delete(
    "/admin/programs/{program_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Admin: delete a degree program and its requirements",
)
async def admin_delete_program(
    program_id: int,
    _admin: Annotated[tuple[dict, dict], Depends(require_admin)] = None,
    uow: UnitOfWork = Depends(get_uow),
    service: DegreeAuditService = Depends(get_degree_audit_service),
) -> None:
    await service.admin_delete_program(uow, id=program_id)
