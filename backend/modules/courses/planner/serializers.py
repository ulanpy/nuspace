from __future__ import annotations

from typing import Dict, Optional

from backend.modules.courses.models.grade_report import (
    PlannerSchedule,
    PlannerScheduleCourse,
    PlannerScheduleSection,
)
from backend.modules.courses.planner.interfaces import CourseCatalogLookup
from backend.modules.courses.planner.schemas import (
    PlannerCourseResponse,
    PlannerScheduleResponse,
    PlannerSectionResponse,
)
from backend.modules.courses.registrar.service import CoursePriorityRecord


class PlannerSerializer:
    def __init__(self, course_catalog: CourseCatalogLookup) -> None:
        self.course_catalog = course_catalog

    def serialize_schedule(
        self,
        schedule: PlannerSchedule,
        selection_counts: Optional[Dict[int, Dict[str, int]]] = None,
        priority_map: Optional[Dict[tuple[str, str], CoursePriorityRecord]] = None,
        term_label_fallback: str | None = None,
        term_value_fallback: str = "",
    ) -> PlannerScheduleResponse:
        selection_counts = selection_counts or {}
        return PlannerScheduleResponse(
            id=schedule.id,
            name=schedule.name,
            courses=[
                self.serialize_course(
                    course,
                    selection_counts.get(course.id, {}),
                    priority_map,
                    term_label_fallback=term_label_fallback,
                    term_value_fallback=term_value_fallback,
                )
                for course in schedule.courses
            ],
        )

    def serialize_course(
        self,
        course: PlannerScheduleCourse,
        selection_counts: Optional[Dict[str, int]] = None,
        priority_map: Optional[Dict[tuple[str, str], CoursePriorityRecord]] = None,
        *,
        term_label_fallback: str | None = None,
        term_value_fallback: str = "",
    ) -> PlannerCourseResponse:
        selection_counts = selection_counts or {}
        priority_map = priority_map or {}
        normalized_code = self.course_catalog.normalize_course_code(course.course_code)
        priority_record = priority_map.get(
            (course.term_value or term_value_fallback, normalized_code)
        )
        term_label = (course.term_label or "").strip()
        if not term_label or term_label.lower() == "unknown term":
            term_label = term_label_fallback or None

        return PlannerCourseResponse(
            id=course.id,
            catalog_id=course.catalog_id,
            course_code=course.course_code,
            title=(course.metadata_json or {}).get("title") or course.course_code,
            level=course.level or None,
            school=course.school or None,
            term_value=course.term_value,
            term_label=term_label,
            capacity_total=course.capacity_total,
            sections=[
                self.serialize_section(
                    section,
                    selection_counts.get(section.section_code, 0),
                )
                for section in course.sections
            ],
            pre_req=priority_record.prerequisite if priority_record else None,
            co_req=priority_record.corequisite if priority_record else None,
            anti_req=priority_record.antirequisite if priority_record else None,
            priority_1=priority_record.priority_1 if priority_record else None,
            priority_2=priority_record.priority_2 if priority_record else None,
            priority_3=priority_record.priority_3 if priority_record else None,
            priority_4=priority_record.priority_4 if priority_record else None,
        )

    @staticmethod
    def serialize_section(
        section: PlannerScheduleSection,
        selected_count: int,
    ) -> PlannerSectionResponse:
        return PlannerSectionResponse(
            id=section.id,
            section_code=section.section_code,
            days=section.days,
            times=section.times,
            room=section.room,
            faculty=section.faculty,
            capacity=section.capacity,
            enrollment_snapshot=section.enrollment_snapshot,
            is_selected=section.is_selected,
            selected_count=selected_count,
        )
