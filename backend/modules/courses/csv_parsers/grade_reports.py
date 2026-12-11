import csv
import logging
from decimal import Decimal
from pathlib import Path
from typing import Any, Dict

from backend.bootstrap.meilisearch import create_meilisearch_client, ensure_index
from backend.common.utils.meilisearch import wait_for_task
from backend.core.database.manager import AsyncDatabaseManager
from backend.core.database.model_registry import import_models
from backend.modules.courses.course_info.catalog import CourseCatalog
from backend.modules.courses.models.grade_report import GradeReport
from backend.modules.courses.search_indexes import COURSE_INFO_INDEX, GRADE_REPORTS_INDEX
from backend.modules.search.embeddings import configure_for_import
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.orm import selectinload

logger = logging.getLogger(__name__)

_CSVS_DIR = Path(__file__).resolve().parent / "csvs"


def resolve_grades_csv_path(csv_arg: str) -> Path:
    """
    Resolve a grades CSV path: file must exist under ``csvs/`` next to this module.
    A single path component (e.g. ``FA2025.csv`` or ``grades.csv``) is resolved as
    ``csvs/<name>``.
    """
    raw = (csv_arg or "").strip()
    if not raw:
        raise ValueError("CSV filename or path is required.")

    p = Path(raw)
    if len(p.parts) == 1 and not raw.startswith(("/", "\\")):
        p = _CSVS_DIR / p.name
    else:
        p = p.expanduser()

    resolved = p.resolve()
    csvs = _CSVS_DIR.resolve()
    try:
        resolved.relative_to(csvs)
    except ValueError as e:
        raise ValueError(
            f"CSV must be inside {csvs} (got {resolved}). Pass a basename or a path under csvs/."
        ) from e

    if not resolved.is_file():
        raise FileNotFoundError(f"CSV not found: {resolved}")
    return resolved


def convert_csv_value(value: str, field_type: str) -> Any:
    """
    Convert CSV string values to appropriate Python types for database insertion.

    Args:
        value: String value from CSV
        field_type: Expected type ('int', 'float', 'str', 'decimal')

    Returns:
        Converted value or None if conversion fails
    """
    if not value or value.strip() == "":
        return None

    value = value.strip()

    try:
        if field_type == "int":
            return int(value)
        elif field_type == "float":
            return float(value)
        elif field_type == "decimal":
            return Decimal(value)
        elif field_type == "str":
            return value
        else:
            return value
    except (ValueError, TypeError) as e:
        logger.warning(f"Failed to convert value '{value}' to {field_type}: {e}")
        return None


def csv_row_to_grade_report(row: Dict[str, str]) -> GradeReport:
    """
    Convert a CSV row dictionary to a GradeReport model instance.

    Args:
        row: Dictionary representing a CSV row

    Returns:
        GradeReport instance
    """
    # Define field type mappings
    field_types = {
        "course_code": "str",
        "course_title": "str",
        "section": "str",
        "grades_count": "int",
        "avg_gpa": "decimal",
        "std_dev": "decimal",
        "median_gpa": "decimal",
        "pct_A": "decimal",
        "pct_B": "decimal",
        "pct_C": "decimal",
        "pct_D": "decimal",
        "pct_F": "decimal",
        "pct_P": "decimal",
        "pct_I": "decimal",
        "pct_AU": "decimal",
        "pct_W_AW": "decimal",
        "letters_count": "int",
        "term": "str",
        "faculty": "str",
    }

    # Convert values to appropriate types
    converted_data = {}
    for field, field_type in field_types.items():
        converted_data[field] = convert_csv_value(row.get(field, ""), field_type)

    return GradeReport(**converted_data)


async def dump_csv_to_database(
    csv_file_path: str,
    db_manager: AsyncDatabaseManager,
    meilisearch_client: AsyncClient,
    batch_size: int = 100,
) -> Dict[str, int]:
    """Import new reports, link course identities, and safely replay identical rows."""
    import_models()
    stats = {"inserted": 0, "reused": 0, "unlinked": 0, "errors": 0}
    with Path(csv_file_path).open(newline="", encoding="utf-8-sig") as csvfile:
        candidates = []
        for row_num, row in enumerate(csv.DictReader(csvfile), start=2):
            try:
                report = csv_row_to_grade_report(row)
                if not report.course_code:
                    raise ValueError("Missing course code")
                candidates.append(report)
            except (ValueError, TypeError, ArithmeticError) as exc:
                stats["errors"] += 1
                logger.warning("Skipped invalid grade CSV row %s: %s", row_num, exc)

    async with db_manager.async_session_maker() as session:
        async with session.begin():
            catalog = await CourseCatalog.load(session)
            terms = {report.term for report in candidates}
            where = GradeReport.term.in_(terms)
            if None in terms:
                where = where | GradeReport.term.is_(None)
            existing = {
                report.content_key(): report
                for report in await session.scalars(
                    select(GradeReport).options(selectinload(GradeReport.course_infos)).where(where)
                )
            }
            selected = {}
            for report in candidates:
                values = report.content_key()
                if values in existing:
                    stats["reused"] += 1
                    selected[values] = existing[values]
                    continue
                report.course_infos = []
                session.add(report)
                existing[values] = selected[values] = report
                stats["inserted"] += 1

            reports = list(selected.values())
            stats["unlinked"] = await catalog.link_grades(reports, create_missing=True)
            # Include reused course identities so a retry can repair its index write.
            course_ids = {course.id for report in reports for course in report.course_infos}
            courses = [catalog.courses[course_id] for course_id in sorted(course_ids)]

        await ensure_index(meilisearch_client, COURSE_INFO_INDEX)
        for index, rows in ((GRADE_REPORTS_INDEX, reports), (COURSE_INFO_INDEX, courses)):
            for offset in range(0, len(rows), batch_size):
                documents = [index.to_document(row) for row in rows[offset : offset + batch_size]]
                task = await meilisearch_client.post(
                    f"/indexes/{index.uid}/documents", json=documents
                )
                await wait_for_task(meilisearch_client, task)
                await index.embed_documents(documents)

    return stats


async def dump_grades_csv(csv_file_path: str, batch_size: int = 100) -> Dict[str, int]:
    """
    Load a grades CSV from ``csvs/`` into the database.

    Args:
        csv_file_path: Path or basename; must resolve to an existing file under ``csvs/``.
        batch_size: Number of records to process in each batch

    Returns:
        Dictionary with statistics: {'inserted': int, 'errors': int}
    """
    resolved = resolve_grades_csv_path(csv_file_path)

    # Create database manager
    db_manager = AsyncDatabaseManager()
    meilisearch_client = create_meilisearch_client()

    try:
        with configure_for_import(db_manager.async_session_maker):
            return await dump_csv_to_database(
                csv_file_path=str(resolved),
                db_manager=db_manager,
                meilisearch_client=meilisearch_client,
                batch_size=batch_size,
            )
    finally:
        await meilisearch_client.aclose()
        await db_manager.async_engine.dispose()


async def analyze_csv_duplicates(csv_file_path: str) -> Dict[str, Any]:
    """
    Analyze the CSV file to identify duplicate patterns and provide insights.

    Args:
        csv_file_path: Same rules as :func:`resolve_grades_csv_path`.

    Returns:
        Dictionary with analysis results
    """
    csv_path = resolve_grades_csv_path(csv_file_path)

    analysis = {
        "total_rows": 0,
        "unique_course_section_term": set(),
        "unique_course_section_term_faculty": set(),
        "duplicates_by_course_section_term": {},
        "duplicates_by_course_section_term_faculty": {},
        "sample_duplicates": [],
    }

    with open(csv_path, "r", encoding="utf-8") as csvfile:
        reader = csv.DictReader(csvfile)

        for row_num, row in enumerate(reader, start=2):
            analysis["total_rows"] += 1

            course_code = row.get("course_code", "").strip()
            section = row.get("section", "").strip()
            term = row.get("term", "").strip()
            faculty = row.get("faculty", "").strip()

            # Create keys for comparison
            key_course_section_term = f"{course_code}|{section}|{term}"
            key_course_section_term_faculty = f"{course_code}|{section}|{term}|{faculty}"

            # Track unique combinations
            analysis["unique_course_section_term"].add(key_course_section_term)
            analysis["unique_course_section_term_faculty"].add(key_course_section_term_faculty)

            # Count duplicates by course_section_term
            if key_course_section_term in analysis["duplicates_by_course_section_term"]:
                analysis["duplicates_by_course_section_term"][key_course_section_term] += 1
            else:
                analysis["duplicates_by_course_section_term"][key_course_section_term] = 1

            # Count duplicates by course_section_term_faculty
            if (
                key_course_section_term_faculty
                in analysis["duplicates_by_course_section_term_faculty"]
            ):
                analysis["duplicates_by_course_section_term_faculty"][
                    key_course_section_term_faculty
                ] += 1
            else:
                analysis["duplicates_by_course_section_term_faculty"][
                    key_course_section_term_faculty
                ] = 1

            # Collect sample duplicates for the first few
            if (
                analysis["duplicates_by_course_section_term"][key_course_section_term] > 1
                and len(analysis["sample_duplicates"]) < 5
            ):
                analysis["sample_duplicates"].append(
                    {
                        "row": row_num,
                        "course_code": course_code,
                        "section": section,
                        "term": term,
                        "faculty": faculty,
                        "key": key_course_section_term,
                    }
                )

    # Calculate statistics
    analysis["unique_course_section_term_count"] = len(analysis["unique_course_section_term"])
    analysis["unique_course_section_term_faculty_count"] = len(
        analysis["unique_course_section_term_faculty"]
    )

    # Find actual duplicates (count > 1)
    analysis["duplicate_course_section_term"] = {
        k: v for k, v in analysis["duplicates_by_course_section_term"].items() if v > 1
    }
    analysis["duplicate_course_section_term_faculty"] = {
        k: v for k, v in analysis["duplicates_by_course_section_term_faculty"].items() if v > 1
    }

    return analysis


if __name__ == "__main__":
    import argparse
    import asyncio
    import sys

    parser = argparse.ArgumentParser(
        description="Load grades CSV into PostgreSQL. File must be under csv_parsers/csvs/."
    )
    parser.add_argument(
        "csv_file",
        help="Basename (e.g. FA2025.csv) or path under csvs/.",
    )
    parser.add_argument(
        "--analyze",
        action="store_true",
        help="Only print duplicate analysis; do not write to the database.",
    )
    args = parser.parse_args()

    async def _run():
        try:
            if args.analyze:
                analysis = await analyze_csv_duplicates(args.csv_file)
                print(f"Total rows: {analysis['total_rows']}")
                print(
                    "Unique course+section+term:",
                    analysis["unique_course_section_term_count"],
                )
                print(
                    "Unique course+section+term+faculty:",
                    analysis["unique_course_section_term_faculty_count"],
                )
                if analysis["sample_duplicates"]:
                    print("Sample duplicates:")
                    for sample in analysis["sample_duplicates"][:5]:
                        print(
                            f"  {sample['course_code']} {sample['section']} "
                            f"{sample['term']} — {sample['faculty']}"
                        )
            else:
                stats = await dump_grades_csv(csv_file_path=args.csv_file)
                print(stats)
        except (ValueError, FileNotFoundError) as e:
            print(f"Error: {e}", file=sys.stderr)
            raise SystemExit(1) from e

    asyncio.run(_run())
