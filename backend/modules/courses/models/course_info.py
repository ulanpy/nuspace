from backend.core.database.models import Base
from sqlalchemy import Column, ForeignKey, Integer, String, Table, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

grade_report_courses = Table(
    "grade_report_courses",
    Base.metadata,
    Column(
        "course_info_id",
        Integer,
        ForeignKey("course_info.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "grade_report_id",
        Integer,
        ForeignKey("grade_reports.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    ),
)


class CourseInfo(Base):
    """A course across semesters, with its last verified curriculum report."""

    __tablename__ = "course_info"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(128), unique=True)
    title: Mapped[str] = mapped_column(String(512))
    aliases: Mapped[list[str]] = mapped_column(JSONB, default=list)
    description: Mapped[str | None] = mapped_column(Text)
    syllabus: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    source_url: Mapped[str | None] = mapped_column(Text)
    source_updated: Mapped[str | None] = mapped_column(String(128))


class CourseInfoCode(Base):
    """A normalized code verified to refer to one course."""

    __tablename__ = "course_info_codes"

    code: Mapped[str] = mapped_column(String(128), primary_key=True)
    course_info_id: Mapped[int] = mapped_column(
        ForeignKey("course_info.id", ondelete="CASCADE"), index=True
    )


class CourseInfoChunk(Base):
    """Searchable text from a section of the verified syllabus."""

    __tablename__ = "course_info_chunks"

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    course_info_id: Mapped[int] = mapped_column(
        ForeignKey("course_info.id", ondelete="CASCADE"), index=True
    )
    course_code: Mapped[str] = mapped_column(String(128))
    course_title: Mapped[str] = mapped_column(String(512))
    section_title: Mapped[str] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
