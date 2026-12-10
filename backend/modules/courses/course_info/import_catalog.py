"""Collect a portable curriculum snapshot and import it on each environment."""

import argparse
import asyncio
from pathlib import Path

import httpx
from backend.modules.courses.models import GradeReport
from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from .catalog import CourseCatalog, CurriculumRecord, normalize_code
from .curriqunet import USER_AGENT, active_courses, fetch_record, report_url, validate_report_url

Records = TypeAdapter(list[CurriculumRecord])


async def collect(output: Path, codes: list[str], previous: Path | None) -> None:
    baseline = {
        record.code: record
        for record in (Records.validate_json(previous.read_bytes()) if previous else [])
    }
    records = []
    skipped = []
    reused = 0
    async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}, timeout=20) as client:
        groups = {}
        if codes:
            for raw_code in codes:
                code = normalize_code(raw_code)
                if code is None:
                    raise ValueError(f"Invalid course code {raw_code!r}")
                try:
                    groups[code] = (await active_courses(client, code)).get(code, [])
                except (httpx.HTTPError, ValueError, KeyError) as exc:
                    skipped.append(f"{code}: {exc}")
        else:
            groups = await active_courses(client)
        for code, rows in groups.items():
            if len(rows) != 1:
                skipped.append(f"{code}: {len(rows)} active rows")
                continue
            row = rows[0]
            prior = baseline.get(code)
            try:
                if (
                    prior
                    and prior.source_updated
                    and prior.source_updated == row.get("LastUpdated")
                    and prior.title == row.get("Title")
                    and prior.source_url == report_url(row)
                ):
                    records.append(prior)
                    reused += 1
                else:
                    record = await fetch_record(client, code, row)
                    if prior:
                        record.aliases = prior.aliases
                    records.append(record)
            except (httpx.HTTPError, ValueError, KeyError) as exc:
                skipped.append(f"{code}: {exc}")
    if not records:
        raise ValueError("No verified reports collected: " + "; ".join(skipped))
    output.write_bytes(Records.dump_json(records, indent=2) + b"\n")
    for problem in skipped:
        print(problem)
    print(f"Collected {len(records)} verified reports ({reused} reused), skipped {len(skipped)}")
    if skipped and codes:
        raise SystemExit(1)


async def apply(snapshot: Path, *, include_grade_only: bool) -> None:
    from backend.bootstrap.meilisearch import create_meilisearch_client, rebuild_indexes
    from backend.core.database.manager import AsyncDatabaseManager
    from backend.core.database.model_registry import import_models
    from backend.modules.courses.models import CourseInfoChunk
    from backend.modules.courses.search_indexes import COURSE_INFO_CHUNKS_INDEX, COURSE_INFO_INDEX
    from backend.modules.search.embeddings import configure_for_import

    records = Records.validate_json(snapshot.read_bytes())
    if not records:
        raise ValueError("Snapshot is empty")
    codes = set()
    for record in records:
        validate_report_url(record.source_url)
        code = normalize_code(record.code)
        if code is None or code in codes:
            raise ValueError(f"Invalid or repeated snapshot code: {record.code}")
        codes.add(code)

    import_models()
    manager = AsyncDatabaseManager()
    try:
        async with manager.async_session_maker() as session:
            async with session.begin():
                catalog = await CourseCatalog.load(session)
                for record in records:
                    await catalog.apply(record)
                unlinked = list(
                    await session.scalars(
                        select(GradeReport)
                        .options(selectinload(GradeReport.course_infos))
                        .where(~GradeReport.course_infos.any())
                    )
                )
                unresolved = await catalog.link_grades(unlinked, create_missing=include_grade_only)
                indexed_ids = set(
                    await session.scalars(select(CourseInfoChunk.course_info_id).distinct())
                )
                refreshed = [
                    catalog.courses[catalog.codes[code]]
                    for code in codes
                    if catalog.codes[code] in indexed_ids
                ]
                if refreshed:
                    from .chunks import refresh_course_chunks

                    await refresh_course_chunks(session, refreshed)
            with configure_for_import(manager.async_session_maker):
                async with create_meilisearch_client() as client:
                    indexes = [COURSE_INFO_INDEX]
                    if refreshed:
                        indexes.append(COURSE_INFO_CHUNKS_INDEX)
                    await rebuild_indexes(client, manager, indexes, batch_size=200)
        print(f"Applied {len(records)} reports, linked {len(unlinked) - unresolved} grade reports")
        print(f"Grade reports still unlinked: {unresolved}")
    finally:
        await manager.async_engine.dispose()


async def index_sections(codes: list[str], *, text_only: bool = False) -> int:
    from backend.bootstrap.meilisearch import create_meilisearch_client, rebuild_index
    from backend.core.database.manager import AsyncDatabaseManager
    from backend.modules.courses.search_indexes import COURSE_INFO_CHUNKS_INDEX
    from backend.modules.search.embeddings import configure_for_import

    from .chunks import refresh_course_chunks

    normalized = set()
    for code in codes:
        if not (canonical_code := normalize_code(code)):
            raise ValueError(f"Invalid course code: {code}")
        normalized.add(canonical_code)
    manager = AsyncDatabaseManager()
    try:
        async with manager.async_session_maker.begin() as session:
            catalog = await CourseCatalog.load(session)
            missing = normalized - catalog.codes.keys()
            if missing:
                raise ValueError(f"Unknown course codes: {', '.join(sorted(missing))}")
            selected = (
                {catalog.codes[code] for code in normalized} if normalized else catalog.courses
            )
            courses = [catalog.courses[course_id] for course_id in sorted(selected)]
            await refresh_course_chunks(session, courses)
        with configure_for_import(manager.async_session_maker, enabled=not text_only):
            async with create_meilisearch_client() as client:
                return await rebuild_index(client, manager, COURSE_INFO_CHUNKS_INDEX, batch_size=50)
    finally:
        await manager.async_engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    collect_command = commands.add_parser("collect")
    collect_command.add_argument("snapshot", type=Path)
    collect_command.add_argument("codes", nargs="*")
    collect_command.add_argument("--previous", type=Path, help="Reuse unchanged verified reports")
    apply_command = commands.add_parser("apply")
    apply_command.add_argument("snapshot", type=Path)
    apply_command.add_argument("--include-grade-only", action="store_true")
    sections_command = commands.add_parser("index-sections")
    sections_command.add_argument("codes", nargs="*")
    sections_command.add_argument(
        "--text-only", action="store_true", help="Skip generating vectors"
    )
    args = parser.parse_args()
    if args.command == "collect":
        asyncio.run(collect(args.snapshot, args.codes, args.previous))
    elif args.command == "apply":
        asyncio.run(apply(args.snapshot, include_grade_only=args.include_grade_only))
    else:
        count = asyncio.run(index_sections(args.codes, text_only=args.text_only))
        print(f"Indexed {count} syllabus chunks")


if __name__ == "__main__":
    main()
