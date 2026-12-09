"""Project verified syllabus sections into stable, searchable chunks."""

import hashlib
import textwrap
from collections.abc import Sequence

from backend.modules.courses.course_info.catalog import Syllabus
from backend.modules.courses.models import CourseInfo, CourseInfoChunk
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

CHUNK_SIZE = 1_800
WEIGHTING_SECTION = "assessment methods weighting"


def _parts(title: str, entries: list[str]) -> list[str]:
    body = "\n".join(entries).strip()
    if not body:
        return []
    if len(body) <= CHUNK_SIZE or title.casefold() == WEIGHTING_SECTION:
        return [body]
    parts: list[str] = []
    pending = ""
    for entry in entries:
        for part in textwrap.wrap(
            entry, CHUNK_SIZE, break_long_words=False, break_on_hyphens=False
        ):
            if pending and len(pending) + len(part) + 1 > CHUNK_SIZE:
                parts.append(pending)
                pending = ""
            pending = f"{pending}\n{part}" if pending else part
    if pending:
        parts.append(pending)
    return parts


def _chunks(course: CourseInfo) -> list[CourseInfoChunk]:
    if not course.syllabus:
        return []
    syllabus = Syllabus.model_validate(course.syllabus)
    sections = {
        f"Course Description ({language})": [description]
        for language, description in syllabus.descriptions.items()
    }
    for section in syllabus.sections:
        sections.setdefault(section.title, []).extend(section.entries)
    return [
        CourseInfoChunk(
            id=f"{course.id}-{hashlib.sha256(title.encode()).hexdigest()[:20]}-{part}",
            course_info_id=course.id,
            course_code=course.code,
            course_title=course.title,
            section_title=title,
            body=body,
        )
        for title, entries in sections.items()
        for part, body in enumerate(_parts(title, entries))
    ]


async def refresh_course_chunks(session: AsyncSession, courses: Sequence[CourseInfo]) -> None:
    """Refresh the selected courses, preserving chunk IDs and removing obsolete vectors."""
    if not courses:
        return
    rows = await session.scalars(
        select(CourseInfoChunk).where(CourseInfoChunk.course_info_id.in_([c.id for c in courses]))
    )
    existing = {row.id: row for row in rows}
    changed = []
    for course in courses:
        for chunk in _chunks(course):
            row = existing.pop(chunk.id, None)
            if row is None:
                session.add(chunk)
            else:
                if (row.course_code, row.course_title, row.body) != (
                    chunk.course_code,
                    chunk.course_title,
                    chunk.body,
                ):
                    changed.append(row.id)
                row.course_code = chunk.course_code
                row.course_title = chunk.course_title
                row.section_title = chunk.section_title
                row.body = chunk.body

    if removed := list(existing):
        await session.execute(delete(CourseInfoChunk).where(CourseInfoChunk.id.in_(removed)))
    if stale := changed + removed:
        await session.execute(
            text(
                "DELETE FROM search_embeddings "
                "WHERE source = 'course_info_chunk' AND key = ANY(:keys)"
            ),
            {"keys": stale},
        )
