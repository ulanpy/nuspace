from __future__ import annotations

from typing import List, Optional

from backend.modules.courses.models.degree_audit import (
    DegreeAuditJob,
    DegreeAuditProgram,
    DegreeAuditResult,
    DegreeAuditYear,
    DegreeRequirement,
    DegreeSpecialRequirement,
)
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession


class DegreeAuditRepository:
    """Persistence layer for degree-audit requirements, pools, years, programs and results."""

    def __init__(self, db_session: AsyncSession) -> None:
        self.db_session = db_session

    # --- Catalog -------------------------------------------------------------

    async def list_year_values(self) -> List[str]:
        result = await self.db_session.execute(
            select(DegreeAuditYear.year).order_by(DegreeAuditYear.year)
        )
        return list(result.scalars().all())

    async def list_program_refs(self) -> List[tuple[str, str, Optional[str]]]:
        """Every program as (program_type, program_name, year), ordered for the catalog."""
        result = await self.db_session.execute(
            select(
                DegreeAuditProgram.program_type,
                DegreeAuditProgram.program_name,
                DegreeAuditProgram.year,
            ).order_by(
                DegreeAuditProgram.program_type,
                DegreeAuditProgram.year,
                DegreeAuditProgram.program_name,
            )
        )
        return [tuple(row) for row in result.all()]

    # --- Requirements --------------------------------------------------------

    async def list_requirements(
        self, *, program_type: str, program_name: str, year: Optional[str]
    ) -> List[DegreeRequirement]:
        result = await self.db_session.execute(
            select(DegreeRequirement)
            .where(
                DegreeRequirement.program_type == program_type,
                DegreeRequirement.program_name == program_name,
                DegreeRequirement.year == year,
            )
            .order_by(DegreeRequirement.position)
        )
        return list(result.scalars().all())

    async def list_requirements_filtered(
        self,
        *,
        program_type: str,
        program_name: Optional[str] = None,
        year: Optional[str] = None,
    ) -> List[DegreeRequirement]:
        stmt = select(DegreeRequirement).where(DegreeRequirement.program_type == program_type)
        if program_name:
            stmt = stmt.where(DegreeRequirement.program_name == program_name)
        if year is not None:
            stmt = stmt.where(DegreeRequirement.year == year)
        stmt = stmt.order_by(DegreeRequirement.program_name, DegreeRequirement.position)
        result = await self.db_session.execute(stmt)
        return list(result.scalars().all())

    async def list_all_requirements(self) -> List[DegreeRequirement]:
        result = await self.db_session.execute(select(DegreeRequirement))
        return list(result.scalars().all())

    async def get_requirement(self, requirement_id: int) -> Optional[DegreeRequirement]:
        return await self.db_session.get(DegreeRequirement, requirement_id)

    async def add_requirement(self, requirement: DegreeRequirement) -> None:
        self.db_session.add(requirement)

    async def delete_requirement(self, requirement: DegreeRequirement) -> None:
        await self.db_session.delete(requirement)

    # --- Special pools -------------------------------------------------------

    async def list_global_specials(self) -> List[DegreeSpecialRequirement]:
        """Special pools that apply to every admission year (year is NULL)."""
        result = await self.db_session.execute(
            select(DegreeSpecialRequirement).where(DegreeSpecialRequirement.year.is_(None))
        )
        return list(result.scalars().all())

    async def list_specials(self) -> List[DegreeSpecialRequirement]:
        result = await self.db_session.execute(
            select(DegreeSpecialRequirement).order_by(DegreeSpecialRequirement.key)
        )
        return list(result.scalars().all())

    async def get_special(self, special_id: int) -> Optional[DegreeSpecialRequirement]:
        return await self.db_session.get(DegreeSpecialRequirement, special_id)

    async def add_special(self, special: DegreeSpecialRequirement) -> None:
        self.db_session.add(special)

    async def delete_special(self, special: DegreeSpecialRequirement) -> None:
        await self.db_session.delete(special)

    # --- Years ---------------------------------------------------------------

    async def get_year(self, year: str) -> Optional[DegreeAuditYear]:
        return await self.db_session.get(DegreeAuditYear, year)

    async def add_year(self, year: DegreeAuditYear) -> None:
        self.db_session.add(year)

    async def list_major_programs(self, year: str) -> List[DegreeAuditProgram]:
        result = await self.db_session.execute(
            select(DegreeAuditProgram).where(
                DegreeAuditProgram.program_type == "major",
                DegreeAuditProgram.year == year,
            )
        )
        return list(result.scalars().all())

    async def list_major_requirements(self, year: str) -> List[DegreeRequirement]:
        result = await self.db_session.execute(
            select(DegreeRequirement)
            .where(
                DegreeRequirement.program_type == "major",
                DegreeRequirement.year == year,
            )
            .order_by(DegreeRequirement.program_name, DegreeRequirement.position)
        )
        return list(result.scalars().all())

    async def delete_year(self, year: str) -> None:
        """Delete an admission year together with its majors and their requirements."""
        await self.db_session.execute(
            delete(DegreeRequirement).where(
                DegreeRequirement.program_type == "major",
                DegreeRequirement.year == year,
            )
        )
        await self.db_session.execute(
            delete(DegreeAuditProgram).where(
                DegreeAuditProgram.program_type == "major",
                DegreeAuditProgram.year == year,
            )
        )
        await self.db_session.execute(delete(DegreeAuditYear).where(DegreeAuditYear.year == year))

    # --- Programs ------------------------------------------------------------

    async def list_programs(
        self,
        *,
        program_type: Optional[str] = None,
        year: Optional[str] = None,
    ) -> List[DegreeAuditProgram]:
        stmt = select(DegreeAuditProgram)
        if program_type:
            stmt = stmt.where(DegreeAuditProgram.program_type == program_type)
        if year is not None:
            stmt = stmt.where(DegreeAuditProgram.year == year)
        stmt = stmt.order_by(
            DegreeAuditProgram.program_type,
            DegreeAuditProgram.year,
            DegreeAuditProgram.program_name,
        )
        result = await self.db_session.execute(stmt)
        return list(result.scalars().all())

    async def get_program(self, program_id: int) -> Optional[DegreeAuditProgram]:
        return await self.db_session.get(DegreeAuditProgram, program_id)

    async def find_program(
        self, *, program_type: str, program_name: str, year: Optional[str]
    ) -> Optional[DegreeAuditProgram]:
        result = await self.db_session.execute(
            select(DegreeAuditProgram).where(
                DegreeAuditProgram.program_type == program_type,
                DegreeAuditProgram.program_name == program_name,
                DegreeAuditProgram.year == year,
            )
        )
        return result.scalars().first()

    async def add_program(self, program: DegreeAuditProgram) -> None:
        self.db_session.add(program)

    async def delete_program(self, program: DegreeAuditProgram) -> None:
        """Delete a program together with its requirements."""
        await self.db_session.execute(
            delete(DegreeRequirement).where(
                DegreeRequirement.program_type == program.program_type,
                DegreeRequirement.program_name == program.program_name,
                DegreeRequirement.year == program.year,
            )
        )
        await self.db_session.delete(program)

    # --- Audit results -------------------------------------------------------

    async def get_audit_result(
        self, *, student_sub: str, admission_year: str, major: str
    ) -> Optional[DegreeAuditResult]:
        result = await self.db_session.execute(
            select(DegreeAuditResult).where(
                DegreeAuditResult.student_sub == student_sub,
                DegreeAuditResult.admission_year == admission_year,
                DegreeAuditResult.major == major,
            )
        )
        return result.scalars().first()

    async def upsert_audit_result(
        self,
        *,
        student_sub: str,
        admission_year: str,
        major: str,
        payload: dict,
    ) -> None:
        row = await self.get_audit_result(
            student_sub=student_sub, admission_year=admission_year, major=major
        )
        if row:
            for key, value in payload.items():
                setattr(row, key, value)
        else:
            self.db_session.add(
                DegreeAuditResult(
                    student_sub=student_sub,
                    admission_year=admission_year,
                    major=major,
                    **payload,
                )
            )

    async def latest_audit_result(
        self,
        *,
        student_sub: str,
        year: Optional[str] = None,
        major: Optional[str] = None,
    ) -> Optional[DegreeAuditResult]:
        stmt = select(DegreeAuditResult).where(DegreeAuditResult.student_sub == student_sub)
        if year:
            stmt = stmt.where(DegreeAuditResult.admission_year == year)
        if major:
            stmt = stmt.where(DegreeAuditResult.major == major)
        stmt = stmt.order_by(DegreeAuditResult.updated_at.desc())
        result = await self.db_session.execute(stmt)
        return result.scalars().first()

    # --- Async audit jobs ---------------------------------------------------

    async def add_job(self, job: DegreeAuditJob) -> None:
        self.db_session.add(job)

    async def get_job(
        self, job_id: str, *, student_sub: Optional[str] = None, for_update: bool = False
    ) -> Optional[DegreeAuditJob]:
        stmt = select(DegreeAuditJob).where(DegreeAuditJob.id == job_id)
        if student_sub is not None:
            stmt = stmt.where(DegreeAuditJob.student_sub == student_sub)
        if for_update:
            stmt = stmt.with_for_update()
        result = await self.db_session.execute(stmt)
        return result.scalars().first()

    async def get_active_job(
        self, *, student_sub: str, request_hash: str
    ) -> Optional[DegreeAuditJob]:
        result = await self.db_session.execute(
            select(DegreeAuditJob)
            .where(
                DegreeAuditJob.student_sub == student_sub,
                DegreeAuditJob.request_hash == request_hash,
                DegreeAuditJob.status.in_(("queued", "running")),
            )
            .order_by(DegreeAuditJob.created_at.desc())
        )
        return result.scalars().first()

    # --- Transaction helpers -------------------------------------------------

    async def flush(self) -> None:
        await self.db_session.flush()

    async def refresh(self, instance) -> None:
        await self.db_session.refresh(instance)
