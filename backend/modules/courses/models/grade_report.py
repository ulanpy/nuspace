"""ORM models for grade reports, course progress, and planner data."""

from backend.common.datetime_utils import utc_now
from backend.core.database.models.base import Base
from backend.modules.courses.models.course_info import CourseInfo, grade_report_courses
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship


class GradeReport(Base):
    """Aggregated historical grade distribution for a course section."""

    __tablename__ = "grade_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    course_code: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    course_title: Mapped[str] = mapped_column(String(512), nullable=True)
    course_infos: Mapped[list[CourseInfo]] = relationship(
        secondary=grade_report_courses, lazy="raise"
    )
    section: Mapped[str] = mapped_column(String(64), nullable=True)
    term: Mapped[str] = mapped_column(String(32), nullable=True, index=True)

    grades_count: Mapped[int] = mapped_column(Integer, nullable=True)
    avg_gpa: Mapped[float] = mapped_column(Numeric(4, 2), nullable=True)
    std_dev: Mapped[float] = mapped_column(Numeric(6, 3), nullable=True)
    median_gpa: Mapped[float] = mapped_column(Numeric(4, 2), nullable=True)

    pct_A: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)
    pct_B: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)
    pct_C: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)
    pct_D: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)
    pct_F: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)
    pct_P: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)
    pct_I: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)
    pct_AU: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)
    pct_W_AW: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)

    letters_count: Mapped[int] = mapped_column(Integer, nullable=True)
    faculty: Mapped[str] = mapped_column(String(256), nullable=True, index=True)

    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    @property
    def joint_course_codes(self) -> list[str]:
        return sorted(info.code for info in self.course_infos) if len(self.course_infos) > 1 else []

    def content_key(self) -> tuple:
        """Identity of an identical imported report, excluding storage metadata."""
        return tuple(
            getattr(self, column.key)
            for column in self.__table__.columns
            if column.key not in {"id", "created_at", "updated_at"}
        )


class Course(Base):
    """Term-specific course offering hydrated from the schedule catalog."""

    __tablename__ = "courses"
    id: Mapped[int] = mapped_column(primary_key=True)
    catalog_id: Mapped[str] = mapped_column(String(128), nullable=False, unique=True, index=True)
    catalog_term_id: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    course_code: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    pre_req: Mapped[str] = mapped_column(String(2048), nullable=True)
    anti_req: Mapped[str] = mapped_column(String(2048), nullable=True)
    co_req: Mapped[str] = mapped_column(String(2048), nullable=True)
    level: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    school: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(512), nullable=True)
    credits: Mapped[int] = mapped_column(Integer, nullable=True)
    term: Mapped[str] = mapped_column(String(32), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    # ORM relationships
    student_courses = relationship("StudentCourse", back_populates="course")
    templates = relationship("CourseTemplate", back_populates="course")


class StudentSchedule(Base):
    """Snapshot of an imported registrar schedule for a student/term."""

    __tablename__ = "student_schedules"
    __table_args__ = (
        UniqueConstraint("student_sub", "term_value", name="uq_student_schedule_student_term"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    student_sub: Mapped[str] = mapped_column(
        ForeignKey("users.sub", ondelete="CASCADE"), nullable=False, index=True
    )
    term_label: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    term_value: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    schedule_data: Mapped[list] = mapped_column(JSONB, nullable=False)
    preferences: Mapped[dict] = mapped_column(JSONB, nullable=False)
    last_synced_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    student = relationship("User")


class StudentCourse(Base):
    """Join table connecting students to the courses they track for grades."""

    __tablename__ = "student_courses"
    __table_args__ = (
        UniqueConstraint(
            "student_sub", "course_id", name="uq_student_courses_student_course_unique"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    student_sub: Mapped[str] = mapped_column(
        ForeignKey("users.sub", ondelete="CASCADE"), nullable=False, index=True
    )
    course_id: Mapped[int] = mapped_column(
        ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True
    )

    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    # ORM relationships
    items = relationship(
        "CourseItem",
        back_populates="student_course",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    course = relationship("Course", back_populates="student_courses")


class CourseItem(Base):
    """
    Stores individual assignment/exam scores for a student in a course.
    """

    __tablename__ = "course_items"

    id: Mapped[int] = mapped_column(primary_key=True)

    student_course_id: Mapped[int] = mapped_column(
        ForeignKey("student_courses.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Assignment/Exam name
    item_name: Mapped[str] = mapped_column(
        String(256), nullable=False
    )  # e.g., "Midterm Exam", "Assignment 1"

    # Weight and scoring
    total_weight_pct: Mapped[float] = mapped_column(
        Numeric(5, 2), nullable=True
    )  # e.g., 20.00 for 20%
    max_score: Mapped[float] = mapped_column(Numeric(7, 2), nullable=True)
    obtained_score: Mapped[float] = mapped_column(Numeric(7, 2), nullable=True)
    # Timestamps
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    # ORM relationships
    student_course = relationship("StudentCourse", back_populates="items")


class CourseTemplate(Base):
    """Per-student grading template that can be reused across semesters."""

    __tablename__ = "course_templates"
    __table_args__ = (
        UniqueConstraint("course_id", "student_sub", name="uq_course_templates_course_student"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    course_id: Mapped[int] = mapped_column(
        ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_sub: Mapped[str] = mapped_column(
        ForeignKey("users.sub", ondelete="CASCADE"), nullable=False, index=True
    )

    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    # ORM relationships
    course = relationship("Course", back_populates="templates")
    items = relationship(
        "TemplateItem",
        back_populates="template",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    student = relationship("User")


class TemplateItem(Base):
    """Individual grading component (e.g., midterm) within a template."""

    __tablename__ = "template_items"

    id: Mapped[int] = mapped_column(primary_key=True)

    template_id: Mapped[int] = mapped_column(
        ForeignKey("course_templates.id", ondelete="CASCADE"), nullable=False, index=True
    )

    item_name: Mapped[str] = mapped_column(String(256), nullable=False)
    total_weight_pct: Mapped[float] = mapped_column(Numeric(5, 2), nullable=True)

    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    # ORM relationships
    template = relationship("CourseTemplate", back_populates="items")


class PlannerSchedule(Base):
    """Student-authored planner schedule containing planned courses/sections."""

    __tablename__ = "planner_schedules"
    # Migration: drop uq_planner_schedule_student; add name column.

    id: Mapped[int] = mapped_column(primary_key=True)
    student_sub: Mapped[str] = mapped_column(
        ForeignKey("users.sub", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False, default="My schedule")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    courses = relationship(
        "PlannerScheduleCourse",
        back_populates="planner_schedule",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PlannerScheduleCourse(Base):
    """Course placeholder that lives within a planner schedule."""

    __tablename__ = "planner_schedule_courses"

    id: Mapped[int] = mapped_column(primary_key=True)
    planner_schedule_id: Mapped[int] = mapped_column(
        ForeignKey("planner_schedules.id", ondelete="CASCADE"), nullable=False, index=True
    )
    catalog_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    course_code: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    level: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    school: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    term_value: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    term_label: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    metadata_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    capacity_total: Mapped[int | None] = mapped_column(Integer, nullable=True)
    enrollment_total: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    planner_schedule = relationship("PlannerSchedule", back_populates="courses")
    sections = relationship(
        "PlannerScheduleSection",
        back_populates="planner_course",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PlannerScheduleSection(Base):
    """Detailed section entry (meeting info) under a planner course."""

    __tablename__ = "planner_schedule_sections"

    id: Mapped[int] = mapped_column(primary_key=True)
    planner_schedule_course_id: Mapped[int] = mapped_column(
        ForeignKey("planner_schedule_courses.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    section_code: Mapped[str] = mapped_column(String(32), nullable=False)
    days: Mapped[str] = mapped_column(String(32), nullable=False)
    times: Mapped[str] = mapped_column(String(64), nullable=False)
    room: Mapped[str | None] = mapped_column(String(128), nullable=True)
    faculty: Mapped[str | None] = mapped_column(String(256), nullable=True)
    capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    enrollment_snapshot: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_selected: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    planner_course = relationship("PlannerScheduleCourse", back_populates="sections")
