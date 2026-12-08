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
    from backend.modules.courses.search_indexes import COURSE_INFO_INDEX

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
            async with create_meilisearch_client() as client:
                await rebuild_indexes(client, manager, [COURSE_INFO_INDEX], batch_size=200)
        print(f"Applied {len(records)} reports, linked {len(unlinked) - unresolved} grade reports")
        print(f"Grade reports still unlinked: {unresolved}")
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
    args = parser.parse_args()
    if args.command == "collect":
        asyncio.run(collect(args.snapshot, args.codes, args.previous))
    else:
        asyncio.run(apply(args.snapshot, include_grade_only=args.include_grade_only))


if __name__ == "__main__":
    main()
