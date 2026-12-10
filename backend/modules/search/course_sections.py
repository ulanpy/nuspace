"""Syllabus sections contribute evidence and rank to their parent course."""

import re
from collections.abc import Sequence
from dataclasses import dataclass

from backend.modules.courses.course_info.catalog import normalize_code
from backend.modules.courses.models import CourseInfoChunk
from backend.modules.search.retrieval import IndexQuery
from backend.modules.search.sources import COURSE_INFO, COURSE_INFO_CHUNKS, source_key

_COURSE_CODE = re.compile(
    r"(?<![a-z0-9])([a-z][a-z0-9-]{1,19}\s*\d{3}(?:[.-]\d+|/[lc]|[a-z]+)?)(?![a-z0-9])",
    re.IGNORECASE | re.ASCII,
)
_DISCRETE_MATH = re.compile(r"\bдискрет(?:к\w*|н\w*\s+математик\w*)\b", re.IGNORECASE)
_MIDTERM = re.compile(r"\b(?:мидтерм\w*|midterms?)\b", re.IGNORECASE)
_SECOND = re.compile(r"\b(?:втор\w*|second|2(?:nd|[-–]?(?:й|ой))?)\b", re.IGNORECASE)
_FIRST = re.compile(r"\b(?:перв\w*|first|1(?:st|[-–]?(?:й|ый))?)\b", re.IGNORECASE)
_WEIGHT = re.compile(r"\b(?:вес\w*|weight\w*|процент\w*|percent\w*)\b", re.IGNORECASE)
_TOPICS = (
    (re.compile(r"\b(?:кредит\w*|ектс|ects|credits?)\b", re.I), "ECTS Student Workload Credits"),
    (
        re.compile(r"\b(?:учебник\w*|литератур\w*|textbook\w*|books?)\b", re.I),
        "Key Books Learning Materials",
    ),
    (re.compile(r"\b(?:тем\w*|программ\w*|topics?|outline)\b", re.I), "Course Outline"),
)


def ordered_course_codes(query: str) -> tuple[str, ...]:
    if code := normalize_code(query.strip(" ?!")):
        return (code,)
    return tuple(
        dict.fromkeys(code for raw in _COURSE_CODE.findall(query) if (code := normalize_code(raw)))
    )


def course_codes(query: str) -> set[str]:
    return set(ordered_course_codes(query))


def matches_course_title(query: str, title: str) -> bool:
    expanded = _DISCRETE_MATH.sub("Discrete Mathematics", query)
    return bool(re.search(rf"(?<!\w){re.escape(title)}(?!\w)", expanded, re.I))


def midterm_number(query: str) -> str | None:
    if not _MIDTERM.search(query):
        return None
    first, second = bool(_FIRST.search(query)), bool(_SECOND.search(query))
    return ("1" if first else "2") if first != second else None


@dataclass(frozen=True)
class CourseSectionQuery:
    course_query: str | None
    section_query: str
    course_id: int | None

    @classmethod
    def build(cls, query: str, matches: set[int]) -> "CourseSectionQuery":
        course_id = next(iter(matches)) if len(matches) == 1 else None
        focus = _COURSE_CODE.sub(" ", query).strip(" .?!") if course_id is not None else query
        if course_id is not None and normalize_code(query.strip(" ?!")):
            focus = ""
        expanded = _DISCRETE_MATH.sub("Discrete Mathematics", query)
        course_query = expanded if expanded != query else None
        if _MIDTERM.search(focus):
            number = midterm_number(focus)
            section = f"Assessment Methods Weighting Midterm {number or ''}".rstrip()
        else:
            section = next((terms for pattern, terms in _TOPICS if pattern.search(focus)), focus)
        if course_id is None and section == focus and course_query:
            section = course_query
        return cls(course_query, section, course_id)

    def index_query(self, limit: int) -> IndexQuery:
        return IndexQuery(
            COURSE_INFO_CHUNKS,
            limit,
            filter=f"course_info_id = {self.course_id}" if self.course_id is not None else None,
            query=self.section_query,
        )


def collapse_chunks(
    keys: Sequence[str],
    chunks: dict[str, CourseInfoChunk],
    evidence: dict[str, CourseInfoChunk],
    *,
    course_id: int | None,
) -> list[str]:
    """Collapse each ranking before fusion so one course gets one vote per branch."""
    parents = []
    for key in keys:
        name, _, chunk_id = key.partition(":")
        if name == COURSE_INFO_CHUNKS.name:
            chunk = chunks.get(chunk_id)
            if chunk is None or (course_id is not None and course_id != chunk.course_info_id):
                continue
            key = source_key(COURSE_INFO, chunk.course_info_id)
            evidence.setdefault(key, chunk)
        parents.append(key)
    return list(dict.fromkeys(parents))
