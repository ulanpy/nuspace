from backend.modules.courses.models.grade_report import PlannerSchedule, PlannerScheduleCourse
from backend.modules.courses.planner.serializers import PlannerSerializer
from backend.modules.courses.registrar.service import CoursePriorityRecord, RegistrarService


def test_priorities_follow_each_course_term_including_legacy_courses():
    schedule = PlannerSchedule(id=1, name="Plan")
    schedule.courses = [
        PlannerScheduleCourse(id=1, catalog_id="old", course_code="MATH 274", term_value="825"),
        PlannerScheduleCourse(id=2, catalog_id="new", course_code="MATH 274", term_value="826"),
        PlannerScheduleCourse(id=3, catalog_id="legacy", course_code="MATH 274"),
    ]
    priorities = {
        ("825", "MATH274"): CoursePriorityRecord(priority_1="Old"),
        ("826", "MATH274"): CoursePriorityRecord(priority_1="Current"),
    }

    result = PlannerSerializer(RegistrarService()).serialize_schedule(
        schedule, priority_map=priorities, term_value_fallback="826"
    )

    assert [course.priority_1 for course in result.courses] == ["Old", "Current", "Current"]
