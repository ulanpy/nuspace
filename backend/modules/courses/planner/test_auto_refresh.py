import pytest
from backend.modules.courses.models.grade_report import (
    PlannerSchedule,
    PlannerScheduleCourse,
    PlannerScheduleSection,
)
from backend.modules.courses.registrar.schemas import CourseScheduleEntry, SemesterOption
from backend.modules.courses.registrar.service import RegistrarService
from fastapi import HTTPException


@pytest.mark.asyncio
async def test_refresh_preserves_selected_ids_and_reports_unavailable(app, db, member, monkeypatch):
    term = "825"
    monkeypatch.setattr(
        app.state, "active_registrar_semester", SemesterOption(value=term, label="Fall")
    )
    async with db.begin() as session:
        plan = PlannerSchedule(student_sub=member.sub, name="Plan")
        course = PlannerScheduleCourse(catalog_id="c", course_code="CS 101", term_value=term)
        missing = PlannerScheduleCourse(catalog_id="m", course_code="CS 102", term_value=term)
        removed = PlannerScheduleCourse(catalog_id="r", course_code="CS 104", term_value=term)
        old_term = PlannerScheduleCourse(catalog_id="o", course_code="CS 103", term_value="824")
        course.sections = [
            PlannerScheduleSection(section_code="1", days="M", times="9", is_selected=True),
            PlannerScheduleSection(section_code="2", days="T", times="10", is_selected=True),
        ]
        missing.sections = [
            PlannerScheduleSection(section_code="1", days="W", times="11", is_selected=True)
        ]
        removed.sections = [
            PlannerScheduleSection(section_code="1", days="W", times="11", is_selected=True)
        ]
        old_term.sections = [
            PlannerScheduleSection(section_code="old", days="M", times="8", is_selected=True)
        ]
        plan.courses = [course, missing, removed, old_term]
        session.add(plan)
        await session.flush()
        plan_id, selected_id = plan.id, course.sections[0].id

    latest_time = "12"

    async def lookup(self, *, course_code, term):
        if course_code == "CS 102":
            raise HTTPException(status_code=502, detail="schedule_unavailable")
        if course_code == "CS 104":
            return None
        return [
            CourseScheduleEntry(section_code="1", days="F", times=latest_time, faculty="New"),
            CourseScheduleEntry(section_code="3", days="R", times="13"),
        ]

    async def priorities(self, course_codes, term):
        return {}

    monkeypatch.setattr(RegistrarService, "get_course_schedule", lookup)
    monkeypatch.setattr(RegistrarService, "fetch_course_priorities", priorities)
    preview = await member.client.get(
        "/api/planner/courses/refresh-preview", params={"schedule_id": plan_id}
    )
    assert preview.status_code == 200, preview.text
    assert set(preview.json()["unavailable_courses"]) == {"CS 102", "CS 104"}
    assert not any("CS 104" in change for change in preview.json()["changes"])
    assert any(
        "CS 101 · 2" in change and "remove this section" in change
        for change in preview.json()["changes"]
    )
    unchanged = await member.client.get("/api/planner", params={"schedule_id": plan_id})
    unchanged_courses = {item["course_code"]: item for item in unchanged.json()["courses"]}
    assert unchanged_courses["CS 101"]["sections"][1]["is_selected"]
    assert "CS 104" in unchanged_courses
    latest_time = "14"
    next_preview = await member.client.get(
        "/api/planner/courses/refresh-preview", params={"schedule_id": plan_id}
    )
    assert next_preview.status_code == 200
    assert any("9 → 14" in change for change in next_preview.json()["changes"])
    legacy = await member.client.post(
        "/api/planner/courses/refresh", params={"schedule_id": plan_id}
    )
    assert legacy.status_code == 410
    response = await member.client.post(
        "/api/planner/courses/apply-updates", params={"schedule_id": plan_id}
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert set(result["unavailable_courses"]) == {"CS 102", "CS 104"}
    courses = {course["course_code"]: course for course in result["courses"]}
    assert courses["CS 104"]["sections"][0]["is_selected"]
    sections = {section["section_code"]: section for section in courses["CS 101"]["sections"]}
    assert set(sections) == {"1", "3"}
    assert sections["1"]["id"] == selected_id and sections["1"]["is_selected"]
    assert (sections["1"]["days"], sections["1"]["times"], sections["1"]["faculty"]) == (
        "F",
        "14",
        "New",
    )
    assert not sections["3"]["is_selected"]
    assert courses["CS 102"]["sections"][0]["is_selected"]
    assert courses["CS 103"]["sections"][0]["section_code"] == "old"
