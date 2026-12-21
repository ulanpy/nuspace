from __future__ import annotations

from backend.common.datetime_utils import utc_now
from backend.core.database.models.base import Base
from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB


class DegreeAuditResult(Base):
    __tablename__ = "degree_audit_results"
    __table_args__ = (
        UniqueConstraint(
            "student_sub", "admission_year", "major", name="uq_degree_audit_user_year_major"
        ),
    )

    id = Column(Integer, primary_key=True)
    student_sub = Column(
        String, ForeignKey("users.sub", ondelete="CASCADE"), nullable=False, index=True
    )
    admission_year = Column(String(16), nullable=False)
    major = Column(String(256), nullable=False)
    results = Column(JSONB, nullable=False)
    summary = Column(JSONB, nullable=True)
    warnings = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    csv_base64 = Column(String, nullable=True)
    unmapped_tc_courses = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("NOW()"))
    updated_at = Column(
        DateTime(timezone=True), nullable=False, server_default=text("NOW()"), onupdate=utc_now
    )


class DegreeRequirement(Base):
    """One parsed degree-audit requirement row for a major or minor program.

    Mirrors the ``Requirement`` dataclass produced by
    ``degree_audit.load_requirements``, plus the program/year key needed to
    locate it. ``year`` is NULL for minors (not year-scoped). ``position``
    preserves the source CSV row order, which the audit engine uses as a
    tie-break when several requirements match the same course.
    """

    __tablename__ = "degree_audit_requirements"
    __table_args__ = (
        Index("ix_degree_audit_requirements_program", "program_type", "program_name", "year"),
    )

    id = Column(Integer, primary_key=True)
    program_type = Column(String(16), nullable=False)  # "major" | "minor"
    program_name = Column(String(256), nullable=False)
    year = Column(String(16), nullable=True)  # NULL for minors
    position = Column(Integer, nullable=False)  # 0-based CSV row order
    course_id = Column(String(64), nullable=True)
    course_code = Column(String(128), nullable=False)
    course_name = Column(String(512), nullable=True)
    credits_need = Column(Float, nullable=False, server_default=text("0"))
    min_grade = Column(String(16), nullable=False, server_default=text("'D'"))
    comments = Column(Text, nullable=True)
    options = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    must_haves = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    must_have_grades = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    excepts = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    # Raw option/must-have/except cells as written in the CSV (e.g. "SOCELECTIVE").
    # ``options``/``must_haves``/``excepts`` above are expanded with the special
    # pools; these keep the unexpanded source so editing a pool re-expands them.
    raw_options = Column(JSONB, nullable=True)
    raw_must_haves = Column(JSONB, nullable=True)
    raw_excepts = Column(JSONB, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("NOW()"))
    updated_at = Column(
        DateTime(timezone=True), nullable=False, server_default=text("NOW()"), onupdate=utc_now
    )


class DegreeSpecialRequirement(Base):
    """A special-table pool (e.g. ``SOCELECTIVE``, ``DSMATH``) as ``key -> [values]``.

    Mirrors ``degree_audit.load_special_requirements``. ``year`` is NULL for the
    global pools that apply to every admission year.
    """

    __tablename__ = "degree_audit_special_requirements"
    __table_args__ = (Index("ix_degree_audit_special_requirements_year_key", "year", "key"),)

    id = Column(Integer, primary_key=True)
    key = Column(String(128), nullable=False)
    year = Column(String(16), nullable=True)  # NULL = global
    values = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("NOW()"))
    updated_at = Column(
        DateTime(timezone=True), nullable=False, server_default=text("NOW()"), onupdate=utc_now
    )


class DegreeAuditYear(Base):
    """An admission year the degree audit knows about (e.g. ``2026``).

    Explicitly tracked so an admin can create an empty year ("from scratch") and
    populate it later, instead of the year only existing once requirements are
    added.
    """

    __tablename__ = "degree_audit_years"

    year = Column(String(16), primary_key=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("NOW()"))
    updated_at = Column(
        DateTime(timezone=True), nullable=False, server_default=text("NOW()"), onupdate=utc_now
    )


class DegreeAuditProgram(Base):
    """A degree program (major under a year, or a year-less minor).

    Explicitly tracked so an admin can create an empty program and add courses
    later. Requirements stay denormalised on ``degree_audit_requirements`` and
    are linked by the natural key ``(program_type, program_name, year)``.
    """

    __tablename__ = "degree_audit_programs"
    __table_args__ = (
        Index("ix_degree_audit_programs_key", "program_type", "program_name", "year"),
    )

    id = Column(Integer, primary_key=True)
    program_type = Column(String(16), nullable=False)  # "major" | "minor"
    program_name = Column(String(256), nullable=False)
    year = Column(String(16), nullable=True)  # NULL for minors
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("NOW()"))
    updated_at = Column(
        DateTime(timezone=True), nullable=False, server_default=text("NOW()"), onupdate=utc_now
    )


class DegreeAuditJob(Base):
    """One queued asynchronous degree-audit computation.

    The row is owned by the API process; the Cloud Run worker never connects to
    Postgres. Input artifacts live under a private GCS prefix, and the worker
    reports progress/completion through OIDC-authenticated API callbacks.
    """

    __tablename__ = "degree_audit_jobs"
    __table_args__ = (
        Index("ix_degree_audit_jobs_status_created", "status", "created_at"),
        Index(
            "uq_degree_audit_jobs_active_request",
            "student_sub",
            "request_hash",
            unique=True,
            postgresql_where=text("status IN ('queued', 'running')"),
        ),
    )

    id = Column(String(36), primary_key=True)
    student_sub = Column(
        String, ForeignKey("users.sub", ondelete="CASCADE"), nullable=False, index=True
    )
    source = Column(String(16), nullable=False)  # "registrar" | "pdf"
    status = Column(String(16), nullable=False, server_default=text("'queued'"))
    admission_year = Column(String(16), nullable=False)
    majors = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    minors = Column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    request_hash = Column(String(64), nullable=False)
    input_prefix = Column(String(256), nullable=False)
    error_code = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("NOW()"))
    started_at = Column(DateTime(timezone=True), nullable=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(
        DateTime(timezone=True), nullable=False, server_default=text("NOW()"), onupdate=utc_now
    )
