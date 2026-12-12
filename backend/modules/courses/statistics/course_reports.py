"""Read and aggregate the historical reports attached to a Course Info record."""

from collections.abc import Sequence
from dataclasses import dataclass
from decimal import ROUND_CEILING, ROUND_FLOOR, Decimal

from backend.modules.courses.models import CourseInfo, GradeReport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

LETTER_GRADES = ("A", "B", "C", "D", "F")
TERM_SEASONS = ("SP", "SU", "FA")


async def course_grade_reports(
    session: AsyncSession, course_id: int, *, include_joint_courses: bool = False
) -> list[GradeReport]:
    stmt = (
        select(GradeReport)
        .where(GradeReport.course_infos.any(CourseInfo.id == course_id))
        .order_by(GradeReport.created_at.desc(), GradeReport.id.desc())
    )
    if include_joint_courses:
        stmt = stmt.options(selectinload(GradeReport.course_infos))
    unique: dict[tuple, GradeReport] = {}
    for report in await session.scalars(stmt):
        unique.setdefault(report.content_key(), report)
    return sorted(unique.values(), key=report_order_key)


def term_order_key(term: str | None) -> tuple[bool, str, int]:
    """Sort key putting the newest term first when used with `reverse=True`."""
    if term and len(term) == 6 and term[:2] in TERM_SEASONS and term[2:].isdigit():
        return (True, term[2:], TERM_SEASONS.index(term[:2]))
    return (False, "", 0)


def _section_key(section: str | None) -> tuple[int, int, str]:
    value = (section or "").strip().upper()
    return (0, int(value), value) if value.isdigit() else (1, 0, value)


def report_order_key(report: GradeReport) -> tuple:
    """Term newest first, then section ascending (numeric sections in numeric order)."""
    known, year, season = term_order_key(report.term)
    # Negate the term parts so a single ascending sort yields newest first.
    year_rank = -int(year) if year else 0
    return (
        not known,
        year_rank,
        -season,
        report.term or "",
        _section_key(report.section),
        -report.id,
    )


def available_grade_terms(reports: Sequence[GradeReport]) -> list[str]:
    terms = {
        term
        for report in reports
        if (term := report.term)
        and len(term) == 6
        and term[:2] in TERM_SEASONS
        and term[2:].isascii()
        and term[2:].isdigit()
    }
    return sorted(terms, key=lambda term: (term[2:], TERM_SEASONS.index(term[:2])), reverse=True)


def grade_section_key(report: GradeReport) -> tuple[str | None, str]:
    return report.term, (report.section or "").strip().upper()


def unique_grade_sections(reports: Sequence[GradeReport]) -> tuple[list[GradeReport], int]:
    """Registrar can repeat a section's totals under every co-instructor."""
    fields = [
        column.key
        for column in GradeReport.__table__.columns
        if column.key
        not in {
            "id",
            "course_code",
            "course_title",
            "term",
            "section",
            "faculty",
            "created_at",
            "updated_at",
        }
    ]
    sections: dict[tuple[str | None, str], dict[tuple, GradeReport]] = {}
    for report in reports:
        cohorts = sections.setdefault(grade_section_key(report), {})
        signature = tuple(getattr(report, field) for field in fields)
        cohorts.setdefault(signature, report)
    unique = [next(iter(cohorts.values())) for cohorts in sections.values() if len(cohorts) == 1]
    return unique, len(sections) - len(unique)


@dataclass(frozen=True)
class WeightedGpa:
    value: Decimal
    grades_count: int
    report_count: int


@dataclass(frozen=True)
class LetterDistribution:
    counts: dict[str, int]
    report_count: int

    @property
    def total(self) -> int:
        return sum(self.counts.values())


def weighted_gpa(reports: Sequence[GradeReport]) -> WeightedGpa | None:
    numerator = Decimal(0)
    grades_count = report_count = 0
    for report in reports:
        if report.avg_gpa is None or not report.grades_count or report.grades_count <= 0:
            continue
        numerator += Decimal(str(report.avg_gpa)) * report.grades_count
        grades_count += report.grades_count
        report_count += 1
    return (
        WeightedGpa(numerator / grades_count, grades_count, report_count) if grades_count else None
    )


def _letter_counts(report: GradeReport) -> dict[str, int] | None:
    total = report.letters_count
    if not total or total <= 0:
        return None
    # These two sources report whole percentages. Later sheets report tenths.
    margin = Decimal("0.5" if report.term in {"FA2023", "SP2024"} else "0.05")
    counts = {}
    for grade in LETTER_GRADES:
        reported = getattr(report, f"pct_{grade}")
        if reported is None or not 0 <= reported <= 100:
            return None
        pct = Decimal(str(reported))
        low = max(0, int(((pct - margin) * total / 100).to_integral_value(ROUND_CEILING)))
        high = min(total, int(((pct + margin) * total / 100).to_integral_value(ROUND_FLOOR)))
        if low != high:
            return None
        counts[grade] = low
    return counts if 0 < sum(counts.values()) <= total else None


def letter_distribution(reports: Sequence[GradeReport]) -> LetterDistribution | None:
    counts = dict.fromkeys(LETTER_GRADES, 0)
    report_count = 0
    for report in reports:
        if recovered := _letter_counts(report):
            for grade, count in recovered.items():
                counts[grade] += count
            report_count += 1
    return LetterDistribution(counts, report_count) if report_count else None
