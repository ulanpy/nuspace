from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator


class AuditSummary(BaseModel):
    total_required: str = Field(..., description="Total credits required by the plan")
    total_applied: str = Field(..., description="Credits applied toward requirements")
    total_remaining: str = Field(..., description="Credits still needed")
    total_taken: str = Field(..., description="Credits taken on transcript")


class AuditRequirementResult(BaseModel):
    course_code: str
    course_name: str
    credits_required: str
    min_grade: str
    status: str
    used_courses: str
    credits_applied: str
    credits_remaining: str
    note: str


class AuditProgramResult(BaseModel):
    name: str
    type: str
    results: List[AuditRequirementResult]
    summary: Optional[AuditSummary] = None
    warnings: List[str] = []


class TCMapping(BaseModel):
    original_code: str = Field(
        ...,
        description="Transfer course code from transcript. Code only.",
        examples=["HST 152"],
    )
    mapped_code: str = Field(
        ...,
        description="NU course code. Use department + space + number, e.g. HST 152.",
        examples=["HST 152"],
    )
    mapped_credits: float


class TCCourse(BaseModel):
    code: str
    title: str
    credits: float


class AuditResponse(BaseModel):
    year: str
    majors: List[str] = []
    minors: List[str] = []
    audits: List[AuditProgramResult] = []
    unmapped_tc_courses: List[TCCourse] = []
    csv_base64: Optional[str] = Field(None, description="Optional base64 CSV of the audit results")


class AuditRequestRegistrar(BaseModel):
    year: str
    majors: List[str]
    minors: List[str] = []
    username: str
    password: str
    tc_mappings: List[TCMapping] = []


class AuditRequestPDF(BaseModel):
    year: str
    majors: List[str]
    minors: List[str] = []
    tc_mappings: List[TCMapping] = []
    pdf_file: bytes = Field(
        ...,
        description="Base64-encoded PDF payload (decoded into bytes by Pydantic).",
        max_length=10 * 1024 * 1024,
    )

    @field_validator("pdf_file")
    def validate_pdf_file_size(cls, value: bytes) -> bytes:
        max_bytes = 10 * 1024 * 1024
        if len(value) > max_bytes:
            raise ValueError("pdf_file_too_large")
        return value


class DegreeAuditJobResponse(BaseModel):
    id: str
    status: str
    source: str
    created_at: datetime
    started_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None
    error: Optional[str] = None


class CatalogYear(BaseModel):
    year: str
    majors: List[str]


class CatalogResponse(BaseModel):
    years: List[CatalogYear]
    minors: List[str] = []


class DegreeRequirement(BaseModel):
    course_code: str
    course_name: str
    credits_need: float
    min_grade: str
    comments: str
    options: List[str]
    must_haves: List[str]
    excepts: List[str]


# --- Admin CRUD schemas (read/write the DB-backed requirements) ---


class DegreeRequirementAdmin(BaseModel):
    id: int
    program_type: str
    program_name: str
    year: Optional[str] = None
    position: int
    course_id: Optional[str] = None
    course_code: str
    course_name: Optional[str] = None
    credits_need: float
    min_grade: str
    comments: Optional[str] = None
    options: List[str] = []
    must_haves: List[str] = []
    must_have_grades: List[str] = []
    excepts: List[str] = []
    raw_options: List[str] = []
    raw_must_haves: List[str] = []
    raw_excepts: List[str] = []


class DegreeRequirementUpsert(BaseModel):
    program_type: str
    program_name: str
    year: Optional[str] = None
    position: int
    course_id: Optional[str] = None
    course_code: str
    course_name: Optional[str] = None
    credits_need: float = 0.0
    min_grade: str = "D"
    comments: Optional[str] = None
    options: List[str] = []
    must_haves: List[str] = []
    must_have_grades: List[str] = []
    excepts: List[str] = []
    # Unexpanded CSV cells (e.g. "SOCELECTIVE"). When provided, the backend
    # re-expands ``options``/``must_haves``/``excepts`` from these.
    raw_options: Optional[List[str]] = None
    raw_must_haves: Optional[List[str]] = None
    raw_excepts: Optional[List[str]] = None


class DegreeSpecialRequirementAdmin(BaseModel):
    id: int
    key: str
    year: Optional[str] = None
    values: List[str] = []


class DegreeSpecialRequirementUpsert(BaseModel):
    key: str
    year: Optional[str] = None
    values: List[str] = []


# --- Admin CRUD schemas (years and programs) ---


class DegreeAuditProgramAdmin(BaseModel):
    id: int
    program_type: str
    program_name: str
    year: Optional[str] = None


class YearUpsert(BaseModel):
    year: str
    copy_from: Optional[str] = Field(
        None, description="Admission year to copy majors from; omit for an empty year."
    )


class YearCreateResult(BaseModel):
    year: str
    copied_programs: int
    copied_requirements: int


class ProgramUpsert(BaseModel):
    program_type: str = Field(..., description='"major" or "minor"')
    program_name: str
    year: Optional[str] = Field(None, description="Admission year; required for majors.")
    copy_from_program: Optional[str] = Field(
        None, description="Existing program name to copy requirements from."
    )
    copy_from_year: Optional[str] = Field(
        None, description="Admission year of the source program (majors only)."
    )


class ProgramCreateResult(BaseModel):
    id: int
    program_type: str
    program_name: str
    year: Optional[str] = None
    copied_requirements: int
