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
        old_term = PlannerScheduleCourse(catalog_id="o", course_code="CS 103", term_value="824")
        course.sections = [
            PlannerScheduleSection(section_code="1", days="M", times="9", is_selected=True),
            PlannerScheduleSection(section_code="2", days="T", times="10", is_selected=True),
        ]
        missing.sections = [
            PlannerScheduleSection(section_code="1", days="W", times="11", is_selected=True)
        ]
        old_term.sections = [
            PlannerScheduleSection(section_code="old", days="M", times="8", is_selected=True)
        ]
        plan.courses = [course, missing, old_term]
        session.add(plan)
        await session.flush()
        plan_id, selected_id = plan.id, course.sections[0].id

    async def lookup(self, *, course_code, term):
        if course_code == "CS 102":
            raise HTTPException(status_code=502, detail="schedule_unavailable")
        return [
            CourseScheduleEntry(section_code="1", days="F", times="12", faculty="New"),
            CourseScheduleEntry(section_code="3", days="R", times="13"),
        ]

    async def priorities(self, course_codes):
        return {}

    monkeypatch.setattr(RegistrarService, "get_course_schedule", lookup)
    monkeypatch.setattr(RegistrarService, "fetch_course_priorities", priorities)
    response = await member.client.post(
        "/api/planner/courses/refresh", params={"schedule_id": plan_id}
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["unavailable_courses"] == ["CS 102"]
    courses = {course["course_code"]: course for course in result["courses"]}
    sections = {section["section_code"]: section for section in courses["CS 101"]["sections"]}
    assert set(sections) == {"1", "3"}
    assert sections["1"]["id"] == selected_id and sections["1"]["is_selected"]
    assert (sections["1"]["days"], sections["1"]["faculty"]) == ("F", "New")
    assert not sections["3"]["is_selected"]
    assert courses["CS 102"]["sections"][0]["is_selected"]
    assert courses["CS 103"]["sections"][0]["section_code"] == "old"
