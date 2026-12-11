"""Course identities shared by curriculum and grade imports."""

import csv
import re
import unicodedata
from collections.abc import Sequence
from functools import cache
from pathlib import Path

from backend.modules.courses.models import CourseInfo, CourseInfoCode, GradeReport
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

_CODE = re.compile(r"([A-Z][A-Z0-9]*?(?:-[A-Z]+)*)[\s-]*([0-9]{1,4}(?:[.-][0-9]+)?(?:II|[A-Z])?)")
_ENGINEERING_CAPSTONE = re.compile(r"ENG[\s-]*400\s+(CEE|СEE|CHME|ELCE|MAE)")
_NURSING_CODE = re.compile(r"NUR[\s-]*([0-9]{1,4})\s*/\s*([LC])")


class SyllabusSection(BaseModel):
    title: str
    entries: list[str]


class Syllabus(BaseModel):
    descriptions: dict[str, str] = Field(default_factory=dict)
    sections: list[SyllabusSection] = Field(default_factory=list)


class CurriculumRecord(BaseModel):
    code: str
    title: str = Field(min_length=1, max_length=512)
    source_url: str
    source_updated: str | None = None
    syllabus: Syllabus
    aliases: list[str] = Field(default_factory=list)


def normalize_code(value: str) -> str | None:
    code = value.strip().removesuffix(":").rstrip().upper()
    if match := _NURSING_CODE.fullmatch(code):
        return f"NUR {match[1]}/{match[2]}"
    if match := _ENGINEERING_CAPSTONE.fullmatch(code):
        return f"ENG 400 {match[1].replace('С', 'C')}"
    match = _CODE.fullmatch(code)
    return f"{match[1]} {match[2]}" if match else None


def report_codes(value: str) -> tuple[str, ...]:
    if code := normalize_code(value):
        return (code,)
    parts = [normalize_code(part) for part in value.split("/")]
    if any(part is None for part in parts):
        return ()
    return tuple(sorted({part for part in parts if part is not None}))


def _section_key(codes: tuple[str, ...], term: str, section: str, faculty: str) -> tuple:
    name = unicodedata.normalize("NFKC", faculty)
    return codes, term.strip().upper(), section.strip().upper(), " ".join(name.casefold().split())


@cache
def verified_joint_sections() -> frozenset[tuple]:
    path = Path(__file__).with_name("verified_joint_sections.csv")
    with path.open(encoding="utf-8", newline="") as stream:
        return frozenset(
            _section_key(report_codes(row["codes"]), row["term"], row["section"], row["faculty"])
            for row in csv.DictReader(stream)
        )


class CourseCatalog:
    """Resolve exact codes and explicitly confirmed aliases within one import."""

    def __init__(
        self, session: AsyncSession, courses: dict[int, CourseInfo], codes: dict[str, int]
    ) -> None:
        self.session = session
        self.courses = courses
        self.codes = codes

    @classmethod
    async def load(cls, session: AsyncSession) -> "CourseCatalog":
        # Grade and curriculum imports assign aliases under the same transaction lock.
        await session.execute(select(func.pg_advisory_xact_lock(731_227_114)))
        courses = {course.id: course for course in await session.scalars(select(CourseInfo))}
        codes = {
            row.code: row.course_info_id for row in await session.scalars(select(CourseInfoCode))
        }
        return cls(session, courses, codes)

    async def _create(self, code: str, title: str) -> CourseInfo:
        course = CourseInfo(code=code, title=title or code, aliases=[])
        self.session.add(course)
        await self.session.flush()
        self.courses[course.id] = course
        self._add_code(code, course)
        return course

    def _add_code(self, code: str, course: CourseInfo) -> None:
        owner = self.codes.get(code)
        if owner == course.id:
            return
        if owner is not None:
            raise ValueError(f"{code} belongs to {self.courses[owner].code}")
        self.session.add(CourseInfoCode(code=code, course_info_id=course.id))
        self.codes[code] = course.id

    async def apply(self, record: CurriculumRecord) -> None:
        code = normalize_code(record.code)
        if not code or not record.syllabus.descriptions:
            raise ValueError(f"Invalid curriculum record for {record.code!r}")
        aliases = {alias for raw in record.aliases if (alias := normalize_code(raw))}
        if any(normalize_code(raw) is None for raw in record.aliases):
            raise ValueError(f"Invalid alias for {record.code}")
        course = (
            self.courses[self.codes[code]]
            if code in self.codes
            else await self._create(code, record.title)
        )
        if course.code != code:
            raise ValueError(f"{code} is already an alias of {course.code}")
        for alias in aliases:
            self._add_code(alias, course)
        course.aliases = sorted(set(course.aliases) | (aliases - {course.code}))
        course.title = record.title
        course.syllabus = record.syllabus.model_dump()
        course.description = record.syllabus.descriptions.get("en") or next(
            iter(record.syllabus.descriptions.values())
        )
        course.source_url = record.source_url
        course.source_updated = record.source_updated

    async def link_grades(self, grades: Sequence[GradeReport], *, create_missing: bool) -> int:
        joint_sections = verified_joint_sections()
        unresolved = 0
        for report in grades:
            if report.course_infos:
                continue
            codes = report_codes(report.course_code)
            if not codes:
                unresolved += 1
                continue
            owners = {self.codes.get(code) for code in codes}
            if len(owners) == 1 and None not in owners:
                report.course_infos = [self.courses[owner] for owner in owners if owner is not None]
                continue
            joint = (
                len(codes) > 1
                and _section_key(
                    codes, report.term or "", report.section or "", report.faculty or ""
                )
                in joint_sections
            )
            if (len(codes) > 1 and not joint) or (None in owners and not create_missing):
                unresolved += 1
                continue
            courses = {}
            for code in codes:
                course = (
                    self.courses[self.codes[code]]
                    if code in self.codes
                    else await self._create(code, report.course_title or code)
                )
                courses[course.id] = course
            report.course_infos = list(courses.values())
        return unresolved
