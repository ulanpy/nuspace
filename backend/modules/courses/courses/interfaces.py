from __future__ import annotations

from typing import List, Protocol, Tuple

from backend.modules.courses.registrar.schemas import (
    CatalogCourse,
    ScheduleResponse,
    ScheduleView,
    SemesterOption,
)


class StudentScheduleRegistrar(Protocol):
    @property
    def schedule_index_uid(self) -> str: ...

    async def sync_schedule(
        self, username: str, password: str, schedule_view: ScheduleView | None = None
    ) -> ScheduleResponse: ...

    async def sync_schedule_for_term(
        self, username: str, password: str, term: SemesterOption, options: list[SemesterOption]
    ) -> ScheduleResponse: ...

    async def list_catalog_semesters(self) -> list[SemesterOption]: ...

    async def find_catalog_course(
        self, *, course_code: str, term_value: str
    ) -> CatalogCourse | None: ...

    def parse_schedule_pdf(self, pdf_file: bytes, *, expected_term: str) -> ScheduleResponse: ...


class CalendarEventSync(Protocol):
    async def sync_events(
        self,
        *,
        desired_events: List[dict],
        kc_access_token: str | None,
        kc_refresh_token: str | None,
    ) -> Tuple[int, int, int, List[str]]: ...
