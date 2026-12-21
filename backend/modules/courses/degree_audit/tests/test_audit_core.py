from backend.modules.courses.degree_audit.audit_core import (
    apply_tc_mappings,
    audit_result_payload,
    run_audits_from_snapshot,
    run_audits_with_requirements,
    serialize_requirement_snapshot,
)
from backend.modules.courses.degree_audit.degree_audit import Requirement
from backend.modules.courses.degree_audit.schemas import TCMapping
from backend.modules.courses.degree_audit.transcript_parser import (
    Course,
    Semester,
    Transcript,
)


def _transcript() -> Transcript:
    return Transcript(
        metadata={"Student Name": "Test Student"},
        semesters=[
            Semester(
                name="Fall 2025",
                courses=[
                    Course(
                        code="MATH 161",
                        title="Calculus I",
                        grade="A",
                        credits=6.0,
                        grade_points=4.0,
                    ),
                    Course(
                        code="HIST 101",
                        title="World History",
                        grade="TC",
                        credits=6.0,
                        grade_points=0.0,
                    ),
                ],
                semester_gpa=4.0,
                credits_enrolled=12.0,
                credits_earned=12.0,
            )
        ],
        overall_gpa=4.0,
        overall_credits_enrolled=12.0,
        overall_credits_earned=12.0,
    )


def _requirement(code: str) -> Requirement:
    return Requirement(
        course_id="",
        course_code=code,
        course_name=f"{code} requirement",
        credits_need=6.0,
        min_grade="D",
        comments="",
        options=[code],
        must_haves=[],
        must_have_grades=[],
        excepts=[],
    )


def test_requirement_snapshot_reproduces_in_process_audit_result() -> None:
    transcript = _transcript()
    major_requirements = {"Computer Science": [_requirement("MATH 161")]}
    minor_requirements = {"History": [_requirement("HST 152")]}

    direct = run_audits_with_requirements(
        transcript,
        year="2025",
        majors=["Computer Science"],
        minors=["History"],
        major_requirements=major_requirements,
        minor_requirements=minor_requirements,
    )
    snapshot = serialize_requirement_snapshot(
        majors=["Computer Science"],
        minors=["History"],
        major_requirements=major_requirements,
        minor_requirements=minor_requirements,
    )
    via_snapshot = run_audits_from_snapshot(
        transcript,
        year="2025",
        majors=["Computer Science"],
        minors=["History"],
        snapshot=snapshot,
    )

    assert direct.model_dump() == via_snapshot.model_dump()
    assert direct.csv_base64 == via_snapshot.csv_base64
    assert audit_result_payload(direct)["results"] == audit_result_payload(via_snapshot)["results"]


def test_tc_mapping_reports_unmapped_transfer_courses() -> None:
    transcript = _transcript()
    work, unmapped = apply_tc_mappings(
        transcript,
        [
            TCMapping(
                original_code="HIST 101",
                mapped_code="HST 152",
                mapped_credits=3.0,
            )
        ],
    )

    course = work.semesters[0].courses[1]
    assert course.code == "HST 152"
    assert course.credits == 3.0
    assert course.grade == "PASS"
    assert unmapped == []
