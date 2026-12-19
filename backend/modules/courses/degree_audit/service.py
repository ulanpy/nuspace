from __future__ import annotations

import base64
import json
from typing import Dict, List, Optional, Tuple

from backend.core.database.uow import UnitOfWork
from backend.modules.courses.degree_audit.degree_audit import (
    Requirement,
    apply_transfer_credit_mappings,
    audit_results_to_csv_string,
    audit_transcript,
    compute_credit_summary,
    encode_must_have_cell,
    encode_option_cell,
    expand_except_cell,
    format_credit,
    list_transfer_credit_lines,
)
from backend.modules.courses.degree_audit.repository import DegreeAuditRepository
from backend.modules.courses.degree_audit.schemas import (
    AuditProgramResult,
    AuditRequirementResult,
    AuditResponse,
    AuditSummary,
    CatalogResponse,
    CatalogYear,
    DegreeAuditProgramAdmin,
    DegreeRequirement,
    DegreeRequirementAdmin,
    DegreeRequirementUpsert,
    DegreeSpecialRequirementAdmin,
    DegreeSpecialRequirementUpsert,
    ProgramCreateResult,
    ProgramUpsert,
    TCCourse,
    TCMapping,
    YearCreateResult,
    YearUpsert,
)
from backend.modules.courses.degree_audit.transcript_parser import (
    Transcript,
    parse_transcript_bytes,
)
from backend.modules.courses.models.degree_audit import (
    DegreeAuditProgram as DegreeAuditProgramRow,
)
from backend.modules.courses.models.degree_audit import (
    DegreeAuditYear as DegreeAuditYearRow,
)
from backend.modules.courses.models.degree_audit import (
    DegreeRequirement as DegreeRequirementRow,
)
from backend.modules.courses.models.degree_audit import (
    DegreeSpecialRequirement as DegreeSpecialRequirementRow,
)
from backend.modules.courses.registrar.clients.registrar_client import RegistrarClient
from backend.modules.courses.registrar.errors import RegistrarUnavailableError
from fastapi import HTTPException, status


class DegreeAuditService:
    """
    Service wrapper for degree audit logic. Requirements are read from Postgres
    (seeded from the CSV files by migration) and transcripts are pulled from the
    registrar or an uploaded PDF.

    SQL and CRUD live in ``DegreeAuditRepository``; the service owns the
    recalculation rules, the audit orchestration and the ``uow`` transaction
    boundary.
    """

    def __init__(self, client_factory=RegistrarClient) -> None:
        self._client_factory = client_factory

    # --- Reads ---------------------------------------------------------------

    async def list_catalog(self, uow: UnitOfWork) -> CatalogResponse:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            year_rows = await repo.list_year_values()
            program_rows = await repo.list_program_refs()

        majors_by_year: Dict[str, List[str]] = {}
        minors: List[str] = []
        for program_type, program_name, year in program_rows:
            if program_type == "minor":
                minors.append(program_name)
            elif year is not None:
                majors_by_year.setdefault(year, []).append(program_name)

        return CatalogResponse(
            years=[
                CatalogYear(year=year, majors=majors_by_year.get(year, [])) for year in year_rows
            ],
            minors=minors,
        )

    async def get_requirements(
        self,
        *,
        year: str,
        name: str,
        type: str = "major",
        uow: UnitOfWork,
    ) -> List[DegreeRequirement]:
        program_type = "minor" if type == "minor" else "major"
        program_year = None if program_type == "minor" else year
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            reqs = await self._load(
                repo,
                program_type=program_type,
                program_name=name,
                year=program_year,
            )
        return [self._to_schema(req) for req in reqs]

    async def _load(
        self,
        repo: DegreeAuditRepository,
        *,
        program_type: str,
        program_name: str,
        year: str | None,
    ) -> List[Requirement]:
        rows = await repo.list_requirements(
            program_type=program_type, program_name=program_name, year=year
        )
        special_map = self._special_map(await repo.list_global_specials())
        return [self._row_to_requirement(row, special_map) for row in rows]

    @staticmethod
    def _special_map(rows: List[DegreeSpecialRequirementRow]) -> Dict[str, List[str]]:
        return {row.key.upper(): list(row.values or []) for row in rows}

    @staticmethod
    def _row_to_requirement(
        row: DegreeRequirementRow, special_map: Dict[str, List[str]]
    ) -> Requirement:
        # Prefer the raw (unexpanded) cells so a special-pool edit propagates.
        if row.raw_options is not None:
            options = [
                encoded
                for cell in row.raw_options
                if (encoded := encode_option_cell(cell, special_map))
            ]
        else:
            options = list(row.options or [])

        if row.raw_must_haves is not None:
            must_haves = [
                pattern
                for cell in row.raw_must_haves
                for pattern in encode_must_have_cell(cell, special_map)
            ]
        else:
            must_haves = list(row.must_haves or [])

        if row.raw_excepts is not None:
            excepts = [
                value for cell in row.raw_excepts for value in expand_except_cell(cell, special_map)
            ]
        else:
            excepts = list(row.excepts or [])

        return Requirement(
            course_id=row.course_id or "",
            course_code=row.course_code,
            course_name=row.course_name or "",
            credits_need=float(row.credits_need or 0.0),
            min_grade=row.min_grade or "D",
            comments=row.comments or "",
            options=options,
            must_haves=must_haves,
            must_have_grades=list(row.must_have_grades or []),
            excepts=excepts,
        )

    @staticmethod
    def _expand_row_from_raw(row: DegreeRequirementRow, special_map: Dict[str, List[str]]) -> None:
        """Rewrite row.options/must_haves/excepts from the raw cells."""
        if row.raw_options is not None:
            row.options = [
                encoded
                for cell in row.raw_options
                if (encoded := encode_option_cell(cell, special_map))
            ]
        if row.raw_must_haves is not None:
            row.must_haves = [
                pattern
                for cell in row.raw_must_haves
                for pattern in encode_must_have_cell(cell, special_map)
            ]
        if row.raw_excepts is not None:
            row.excepts = [
                value for cell in row.raw_excepts for value in expand_except_cell(cell, special_map)
            ]

    @staticmethod
    def _to_schema(req: Requirement) -> DegreeRequirement:
        return DegreeRequirement(
            course_code=req.course_code,
            course_name=req.course_name,
            credits_need=req.credits_need,
            min_grade=req.min_grade,
            comments=req.comments,
            options=req.options,
            must_haves=req.must_haves,
            excepts=req.excepts,
        )

    # --- Audits ---------------------------------------------------------------

    async def audit_with_registrar(
        self,
        *,
        year: str,
        majors: List[str],
        minors: List[str],
        username: str,
        password: str,
        student_sub: str,
        uow: UnitOfWork,
        tc_mappings: List[TCMapping] | None = None,
    ) -> AuditResponse:
        transcript = await self._fetch_transcript_from_registrar(username, password)
        work, unmapped_tc = self._transcript_with_tc_mappings(transcript, tc_mappings or [])
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            response = await self._run_audits(
                work, year=year, majors=majors, minors=minors, repo=repo
            )
        response.unmapped_tc_courses = unmapped_tc
        await self._save_result(
            uow=uow,
            student_sub=student_sub,
            year=year,
            majors=majors,
            minors=minors,
            response=response,
        )
        return response

    async def audit_with_pdf(
        self,
        *,
        year: str,
        majors: List[str],
        minors: List[str],
        pdf_file: bytes,
        student_sub: str,
        uow: UnitOfWork,
        tc_mappings: List[TCMapping] | None = None,
    ) -> AuditResponse:
        try:
            transcript = parse_transcript_bytes(_normalize_pdf_bytes(pdf_file))
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="invalid_transcript_pdf",
            )
        work, unmapped_tc = self._transcript_with_tc_mappings(transcript, tc_mappings or [])
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            response = await self._run_audits(
                work, year=year, majors=majors, minors=minors, repo=repo
            )
        response.unmapped_tc_courses = unmapped_tc
        await self._save_result(
            uow=uow,
            student_sub=student_sub,
            year=year,
            majors=majors,
            minors=minors,
            response=response,
        )
        return response

    def _transcript_with_tc_mappings(
        self, transcript: Transcript, tc_mappings: List[TCMapping]
    ) -> Tuple[Transcript, List[TCCourse]]:
        if tc_mappings:
            work = apply_transfer_credit_mappings(transcript, tc_mappings)
        else:
            work = transcript
        unmapped = [
            TCCourse(code=c, title=t, credits=cr) for c, t, cr in list_transfer_credit_lines(work)
        ]
        return work, unmapped

    async def _fetch_transcript_from_registrar(self, username: str, password: str) -> Transcript:
        try:
            async with self._client_factory() as client:
                pdf_bytes = await client.fetch_unofficial_transcript_pdf(username, password)
        except ValueError as exc:
            if str(exc) == "Invalid registrar credentials":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="invalid_registrar_credentials",
                ) from exc
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="registrar_transcript_unavailable",
            ) from exc
        except RegistrarUnavailableError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=exc.detail,
            ) from exc

        try:
            return parse_transcript_bytes(_normalize_pdf_bytes(pdf_bytes))
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="invalid_transcript_pdf",
            )

    async def _run_audits(
        self,
        transcript: Transcript,
        *,
        year: str,
        majors: List[str],
        minors: List[str],
        repo: DegreeAuditRepository,
    ) -> AuditResponse:
        audits = []
        csv_b64 = None

        for major in majors:
            requirements = await self._load(
                repo, program_type="major", program_name=major, year=year
            )
            audit_results = audit_transcript(transcript, requirements, expected_major=major)
            summary_raw = compute_credit_summary(transcript, requirements, audit_results)

            results_out = [
                AuditRequirementResult(
                    course_code=res.requirement.course_code,
                    course_name=res.requirement.course_name,
                    credits_required=format_credit(res.requirement.credits_need),
                    min_grade=res.requirement.min_grade,
                    status=res.status,
                    used_courses="; ".join(res.used_courses),
                    credits_applied=format_credit(res.credits_applied),
                    credits_remaining=format_credit(res.credits_remaining),
                    note=res.note or res.requirement.comments,
                )
                for res in audit_results
            ]
            summary = AuditSummary(**summary_raw) if summary_raw else None

            if csv_b64 is None:
                csv_data = audit_results_to_csv_string(audit_results, summary=summary_raw)
                csv_b64 = base64.b64encode(csv_data.encode("utf-8")).decode("ascii")

            audits.append(
                AuditProgramResult(
                    name=major,
                    type="major",
                    results=results_out,
                    summary=summary,
                    warnings=[],
                )
            )

        for minor in minors:
            requirements = await self._load(
                repo, program_type="minor", program_name=minor, year=None
            )
            audit_results = audit_transcript(transcript, requirements, expected_major=minor)
            summary_raw = compute_credit_summary(transcript, requirements, audit_results)

            results_out = [
                AuditRequirementResult(
                    course_code=res.requirement.course_code,
                    course_name=res.requirement.course_name,
                    credits_required=format_credit(res.requirement.credits_need),
                    min_grade=res.requirement.min_grade,
                    status=res.status,
                    used_courses="; ".join(res.used_courses),
                    credits_applied=format_credit(res.credits_applied),
                    credits_remaining=format_credit(res.credits_remaining),
                    note=res.note or res.requirement.comments,
                )
                for res in audit_results
            ]
            summary = AuditSummary(**summary_raw) if summary_raw else None

            audits.append(
                AuditProgramResult(
                    name=minor,
                    type="minor",
                    results=results_out,
                    summary=summary,
                    warnings=[],
                )
            )

        return AuditResponse(
            year=year,
            majors=majors,
            minors=minors,
            audits=audits,
            csv_base64=csv_b64,
        )

    async def _save_result(
        self,
        *,
        uow: UnitOfWork,
        student_sub: str,
        year: str,
        majors: List[str],
        minors: List[str],
        response: AuditResponse,
    ) -> None:
        major_key = json.dumps({"majors": majors, "minors": minors}, sort_keys=True)
        payload = dict(
            results=[r.model_dump() for r in response.audits],
            summary=None,
            warnings=[],
            csv_base64=response.csv_base64,
        )
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            await repo.upsert_audit_result(
                student_sub=student_sub,
                admission_year=year,
                major=major_key,
                payload=payload,
            )

    async def get_cached_result(
        self,
        *,
        student_sub: str,
        uow: UnitOfWork,
        year: Optional[str] = None,
        major: Optional[str] = None,
    ) -> Optional[AuditResponse]:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            row = await repo.latest_audit_result(student_sub=student_sub, year=year, major=major)
        if not row:
            return None

        try:
            parsed = json.loads(row.major)
            majors = parsed.get("majors", [])
            minors = parsed.get("minors", [])
        except Exception:
            majors = [row.major]
            minors = []

        if (
            row.results
            and isinstance(row.results, list)
            and len(row.results) > 0
            and "name" in row.results[0]
        ):
            audits = [AuditProgramResult(**a) for a in row.results]
        else:
            audits = [
                AuditProgramResult(
                    name=row.major,
                    type="major",
                    results=(
                        [AuditRequirementResult(**r) for r in row.results] if row.results else []
                    ),
                    summary=AuditSummary(**row.summary) if row.summary else None,
                    warnings=row.warnings or [],
                )
            ]

        return AuditResponse(
            year=row.admission_year,
            majors=majors,
            minors=minors,
            audits=audits,
            csv_base64=row.csv_base64,
        )

    # --- Admin CRUD (requirements) -------------------------------------------

    async def admin_list_requirements(
        self,
        uow: UnitOfWork,
        *,
        program_type: str,
        program_name: Optional[str] = None,
        year: Optional[str] = None,
    ) -> List[DegreeRequirementAdmin]:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            rows = await repo.list_requirements_filtered(
                program_type=program_type, program_name=program_name, year=year
            )
        return [self._req_row_to_admin(row) for row in rows]

    async def admin_get_requirement(self, uow: UnitOfWork, *, id: int) -> DegreeRequirementAdmin:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            row = await repo.get_requirement(id)
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="requirement_not_found"
            )
        return self._req_row_to_admin(row)

    async def admin_upsert_requirement(
        self, uow: UnitOfWork, *, payload: DegreeRequirementUpsert, id: Optional[int] = None
    ) -> DegreeRequirementAdmin:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            if id is not None:
                row = await repo.get_requirement(id)
                if row is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND, detail="requirement_not_found"
                    )
            else:
                row = DegreeRequirementRow()
                await repo.add_requirement(row)
            raw_keys = ("raw_options", "raw_must_haves", "raw_excepts")
            for key, value in payload.model_dump().items():
                # A missing raw field (older caller) must not erase the stored
                # raw cells.
                if key in raw_keys and value is None:
                    continue
                setattr(row, key, value)

            if any(getattr(payload, key) is not None for key in raw_keys):
                # Re-derive the expanded fields from the raw cells so editing a
                # requirement (and later editing a special pool) stays in sync.
                special_map = self._special_map(await repo.list_global_specials())
                self._expand_row_from_raw(row, special_map)

            await repo.flush()
            await repo.refresh(row)
            admin = self._req_row_to_admin(row)
        return admin

    async def admin_delete_requirement(self, uow: UnitOfWork, *, id: int) -> None:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            row = await repo.get_requirement(id)
            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="requirement_not_found"
                )
            await repo.delete_requirement(row)

    @staticmethod
    def _req_row_to_admin(row: DegreeRequirementRow) -> DegreeRequirementAdmin:
        return DegreeRequirementAdmin(
            id=row.id,
            program_type=row.program_type,
            program_name=row.program_name,
            year=row.year,
            position=row.position,
            course_id=row.course_id,
            course_code=row.course_code,
            course_name=row.course_name,
            credits_need=row.credits_need,
            min_grade=row.min_grade,
            comments=row.comments,
            options=list(row.options or []),
            must_haves=list(row.must_haves or []),
            must_have_grades=list(row.must_have_grades or []),
            excepts=list(row.excepts or []),
            raw_options=list(row.raw_options or []),
            raw_must_haves=list(row.raw_must_haves or []),
            raw_excepts=list(row.raw_excepts or []),
        )

    # --- Admin CRUD (special pools) ------------------------------------------

    async def admin_list_special(self, uow: UnitOfWork) -> List[DegreeSpecialRequirementAdmin]:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            rows = await repo.list_specials()
        return [self._special_row_to_admin(row) for row in rows]

    async def admin_get_special(self, uow: UnitOfWork, *, id: int) -> DegreeSpecialRequirementAdmin:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            row = await repo.get_special(id)
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="special_requirement_not_found"
            )
        return self._special_row_to_admin(row)

    async def admin_upsert_special(
        self, uow: UnitOfWork, *, payload: DegreeSpecialRequirementUpsert, id: Optional[int] = None
    ) -> DegreeSpecialRequirementAdmin:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            if id is not None:
                row = await repo.get_special(id)
                if row is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="special_requirement_not_found",
                    )
            else:
                row = DegreeSpecialRequirementRow()
                await repo.add_special(row)
            row.key = payload.key
            row.year = payload.year
            row.values = payload.values
            await repo.flush()
            if id is not None:
                # Pool members changed: re-expand every requirement's stored
                # expanded fields from its raw cells so admin reads stay in sync.
                special_map = self._special_map(await repo.list_global_specials())
                for requirement in await repo.list_all_requirements():
                    self._expand_row_from_raw(requirement, special_map)
            await repo.flush()
            await repo.refresh(row)
            admin = self._special_row_to_admin(row)
        return admin

    async def admin_delete_special(self, uow: UnitOfWork, *, id: int) -> None:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            row = await repo.get_special(id)
            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="special_requirement_not_found"
                )
            await repo.delete_special(row)

    @staticmethod
    def _special_row_to_admin(row: DegreeSpecialRequirementRow) -> DegreeSpecialRequirementAdmin:
        return DegreeSpecialRequirementAdmin(
            id=row.id,
            key=row.key,
            year=row.year,
            values=list(row.values or []),
        )

    # --- Admin CRUD (years and programs) --------------------------------------

    async def admin_list_years(self, uow: UnitOfWork) -> List[str]:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            years = await repo.list_year_values()
        return list(years)

    async def admin_create_year(self, uow: UnitOfWork, *, payload: YearUpsert) -> YearCreateResult:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            if await repo.get_year(payload.year) is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT, detail="year_already_exists"
                )
            await repo.add_year(DegreeAuditYearRow(year=payload.year))

            copied_programs = 0
            copied_requirements = 0
            if payload.copy_from:
                for source in await repo.list_major_programs(payload.copy_from):
                    await repo.add_program(
                        DegreeAuditProgramRow(
                            program_type="major",
                            program_name=source.program_name,
                            year=payload.year,
                        )
                    )
                    copied_programs += 1

                for source in await repo.list_major_requirements(payload.copy_from):
                    await repo.add_requirement(self._clone_requirement(source, year=payload.year))
                    copied_requirements += 1

            await repo.flush()
        return YearCreateResult(
            year=payload.year,
            copied_programs=copied_programs,
            copied_requirements=copied_requirements,
        )

    async def admin_delete_year(self, uow: UnitOfWork, *, year: str) -> None:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            await repo.delete_year(year)

    async def admin_list_programs(
        self,
        uow: UnitOfWork,
        *,
        program_type: Optional[str] = None,
        year: Optional[str] = None,
    ) -> List[DegreeAuditProgramAdmin]:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            rows = await repo.list_programs(program_type=program_type, year=year)
        return [self._program_row_to_admin(row) for row in rows]

    async def admin_create_program(
        self, uow: UnitOfWork, *, payload: ProgramUpsert
    ) -> ProgramCreateResult:
        program_type = payload.program_type
        program_year = payload.year if program_type == "major" else None
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            existing = await repo.find_program(
                program_type=program_type,
                program_name=payload.program_name,
                year=program_year,
            )
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT, detail="program_already_exists"
                )

            program = DegreeAuditProgramRow(
                program_type=program_type,
                program_name=payload.program_name,
                year=program_year,
            )
            await repo.add_program(program)

            copied = 0
            if payload.copy_from_program:
                for source in await repo.list_requirements(
                    program_type=program_type,
                    program_name=payload.copy_from_program,
                    year=payload.copy_from_year,
                ):
                    await repo.add_requirement(
                        self._clone_requirement(
                            source, program_name=payload.program_name, year=program_year
                        )
                    )
                    copied += 1

            await repo.flush()
            await repo.refresh(program)
            program_id = program.id
        return ProgramCreateResult(
            id=program_id,
            program_type=program_type,
            program_name=payload.program_name,
            year=program_year,
            copied_requirements=copied,
        )

    async def admin_delete_program(self, uow: UnitOfWork, *, id: int) -> None:
        async with uow:
            repo = uow.get_repo(DegreeAuditRepository)
            program = await repo.get_program(id)
            if program is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="program_not_found"
                )
            await repo.delete_program(program)

    @staticmethod
    def _program_row_to_admin(row: DegreeAuditProgramRow) -> DegreeAuditProgramAdmin:
        return DegreeAuditProgramAdmin(
            id=row.id,
            program_type=row.program_type,
            program_name=row.program_name,
            year=row.year,
        )

    @staticmethod
    def _clone_requirement(
        source: DegreeRequirementRow,
        *,
        program_name: Optional[str] = None,
        year: Optional[str] = None,
    ) -> DegreeRequirementRow:
        """Copy a requirement row, optionally re-keying its program and year."""
        return DegreeRequirementRow(
            program_type=source.program_type,
            program_name=program_name if program_name is not None else source.program_name,
            year=year,
            position=source.position,
            course_id=source.course_id,
            course_code=source.course_code,
            course_name=source.course_name,
            credits_need=source.credits_need,
            min_grade=source.min_grade,
            comments=source.comments,
            options=list(source.options or []),
            must_haves=list(source.must_haves or []),
            must_have_grades=list(source.must_have_grades or []),
            excepts=list(source.excepts or []),
            raw_options=list(source.raw_options) if source.raw_options is not None else None,
            raw_must_haves=(
                list(source.raw_must_haves) if source.raw_must_haves is not None else None
            ),
            raw_excepts=list(source.raw_excepts) if source.raw_excepts is not None else None,
        )


def _normalize_pdf_bytes(pdf_bytes: bytes) -> bytes:
    """Normalize JSON/base64 payloads into raw PDF bytes for parsing.

    When the frontend posts JSON, the PDF is base64-encoded and arrives as bytes
    that begin with the base64 header (e.g. b"JVBER"). This helper decodes
    base64 when needed so the parser always receives bytes starting with b"%PDF".
    """
    if pdf_bytes.startswith(b"%PDF"):
        return pdf_bytes
    decoded = _try_b64(pdf_bytes)
    if decoded and decoded.startswith(b"%PDF"):
        return decoded
    return pdf_bytes


def _try_b64(value: bytes | str) -> bytes | None:
    """Best-effort base64 decode helper for PDF payloads."""
    try:
        return base64.b64decode(value, validate=True)
    except Exception:
        return None
