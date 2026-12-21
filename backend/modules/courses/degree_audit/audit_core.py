"""Pure degree-audit computation shared by the HTTP API and the async worker.

Nothing in this module touches Postgres, FastAPI, or any network client. A
requirement snapshot is loaded by the API at job-creation time and serialized
into the job input bundle, so the worker can reproduce the exact computation
without database access.
"""

from __future__ import annotations

import base64
import json
from dataclasses import asdict
from typing import Dict, List, Mapping, Sequence

from backend.modules.courses.degree_audit.degree_audit import (
    Requirement,
    apply_transfer_credit_mappings,
    audit_results_to_csv_string,
    audit_transcript,
    compute_credit_summary,
    format_credit,
    list_transfer_credit_lines,
)
from backend.modules.courses.degree_audit.schemas import (
    AuditProgramResult,
    AuditRequirementResult,
    AuditResponse,
    AuditSummary,
    TCCourse,
)
from backend.modules.courses.degree_audit.transcript_parser import Transcript

REQUIREMENT_SNAPSHOT_VERSION = 1


def serialize_requirement(requirement: Requirement) -> dict:
    return asdict(requirement)


def deserialize_requirement(data: Mapping[str, object]) -> Requirement:
    return Requirement(
        course_id=str(data.get("course_id") or ""),
        course_code=str(data.get("course_code") or ""),
        course_name=str(data.get("course_name") or ""),
        credits_need=float(data.get("credits_need") or 0.0),
        min_grade=str(data.get("min_grade") or "D"),
        comments=str(data.get("comments") or ""),
        options=[str(value) for value in (data.get("options") or [])],
        must_haves=[str(value) for value in (data.get("must_haves") or [])],
        must_have_grades=[str(value) for value in (data.get("must_have_grades") or [])],
        excepts=[str(value) for value in (data.get("excepts") or [])],
    )


def serialize_requirement_snapshot(
    *,
    majors: Sequence[str],
    minors: Sequence[str],
    major_requirements: Mapping[str, Sequence[Requirement]],
    minor_requirements: Mapping[str, Sequence[Requirement]],
) -> dict:
    return {
        "version": REQUIREMENT_SNAPSHOT_VERSION,
        "majors": {
            major: [serialize_requirement(r) for r in major_requirements.get(major, [])]
            for major in majors
        },
        "minors": {
            minor: [serialize_requirement(r) for r in minor_requirements.get(minor, [])]
            for minor in minors
        },
    }


def requirements_from_snapshot(
    snapshot: Mapping[str, object],
) -> tuple[Dict[str, List[Requirement]], Dict[str, List[Requirement]]]:
    major_map = snapshot.get("majors") or {}
    minor_map = snapshot.get("minors") or {}
    if not isinstance(major_map, Mapping) or not isinstance(minor_map, Mapping):
        raise ValueError("Invalid requirement snapshot")
    majors = {
        str(name): [deserialize_requirement(row) for row in rows]
        for name, rows in major_map.items()
    }
    minors = {
        str(name): [deserialize_requirement(row) for row in rows]
        for name, rows in minor_map.items()
    }
    return majors, minors


def apply_tc_mappings(
    transcript: Transcript, tc_mappings: Sequence[object]
) -> tuple[Transcript, List[TCCourse]]:
    """Apply transfer-credit mappings and return the unmapped TC courses."""
    if tc_mappings:
        work = apply_transfer_credit_mappings(transcript, tc_mappings)
    else:
        work = transcript
    unmapped = [
        TCCourse(code=code, title=title, credits=credits)
        for code, title, credits in list_transfer_credit_lines(work)
    ]
    return work, unmapped


def _program_result(
    transcript: Transcript,
    *,
    program_type: str,
    name: str,
    requirements: Sequence[Requirement],
    csv_base64: str | None,
) -> tuple[AuditProgramResult, str | None]:
    audit_results = audit_transcript(transcript, list(requirements), expected_major=name)
    summary_raw = compute_credit_summary(transcript, list(requirements), audit_results)
    results_out = [
        AuditRequirementResult(
            course_code=res.requirement.course_code,
            course_name=res.requirement.course_name,
            credits_required=format_credit(res.requirement.credits_need),
            min_grade=res.requirement.min_grade,
            status=res.status,
            used_courses="; ".join(res.used_courses),
            credits_applied=format_credit(res.credits_applied),
            credits_remaining=format_credit(res.credits_remaining),
            note=res.note or res.requirement.comments,
        )
        for res in audit_results
    ]
    summary = AuditSummary(**summary_raw) if summary_raw else None

    if csv_base64 is None:
        csv_data = audit_results_to_csv_string(audit_results, summary=summary_raw)
        csv_base64 = base64.b64encode(csv_data.encode("utf-8")).decode("ascii")

    return (
        AuditProgramResult(
            name=name,
            type=program_type,
            results=results_out,
            summary=summary,
            warnings=[],
        ),
        csv_base64,
    )


def run_audits_with_requirements(
    transcript: Transcript,
    *,
    year: str,
    majors: Sequence[str],
    minors: Sequence[str],
    major_requirements: Mapping[str, Sequence[Requirement]],
    minor_requirements: Mapping[str, Sequence[Requirement]],
) -> AuditResponse:
    audits: List[AuditProgramResult] = []
    csv_b64: str | None = None

    for major in majors:
        result, csv_b64 = _program_result(
            transcript,
            program_type="major",
            name=major,
            requirements=major_requirements.get(major, []),
            csv_base64=csv_b64,
        )
        audits.append(result)

    for minor in minors:
        result, csv_b64 = _program_result(
            transcript,
            program_type="minor",
            name=minor,
            requirements=minor_requirements.get(minor, []),
            csv_base64=csv_b64,
        )
        audits.append(result)

    return AuditResponse(
        year=year,
        majors=list(majors),
        minors=list(minors),
        audits=audits,
        csv_base64=csv_b64,
    )


def run_audits_from_snapshot(
    transcript: Transcript,
    *,
    year: str,
    majors: Sequence[str],
    minors: Sequence[str],
    snapshot: Mapping[str, object],
) -> AuditResponse:
    major_requirements, minor_requirements = requirements_from_snapshot(snapshot)
    return run_audits_with_requirements(
        transcript,
        year=year,
        majors=majors,
        minors=minors,
        major_requirements=major_requirements,
        minor_requirements=minor_requirements,
    )


def audit_major_key(majors: Sequence[str], minors: Sequence[str]) -> str:
    return json.dumps({"majors": list(majors), "minors": list(minors)}, sort_keys=True)


def audit_result_payload(response: AuditResponse) -> dict:
    return dict(
        results=[result.model_dump() for result in response.audits],
        summary=None,
        warnings=[],
        csv_base64=response.csv_base64,
        unmapped_tc_courses=[
            course.model_dump(mode="json") for course in response.unmapped_tc_courses
        ],
    )
