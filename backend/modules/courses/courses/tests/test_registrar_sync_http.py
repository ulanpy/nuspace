import base64
from io import BytesIO

import pytest
from backend.modules.courses.courses.repository import CourseRepository
from backend.modules.courses.models.grade_report import (
    Course,
    CourseItem,
    StudentCourse,
    StudentSchedule,
)
from backend.modules.courses.registrar.clients.registrar_client import (
    RegistrarClient,
    TimetableCandidate,
)
from backend.modules.courses.registrar.schedule_sync import _recreate_schedule_index
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from sqlalchemy import select


def schedule_pdf(code: str, heading: str = "Personal Schedule") -> str:
    writer = PdfWriter()
    page = writer.add_blank_page(612, 792)
    page[NameObject("/Resources")] = DictionaryObject(
        {
            NameObject("/Font"): DictionaryObject(
                {
                    NameObject("/F1"): DictionaryObject(
                        {
                            NameObject("/Type"): NameObject("/Font"),
                            NameObject("/Subtype"): NameObject("/Type1"),
                            NameObject("/BaseFont"): NameObject("/Helvetica"),
                        }
                    )
                }
            )
        }
    )
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 12 Tf 30 720 Td ({heading}) Tj 0 -20 Td ({code}) Tj ET".encode())
    page.replace_contents(stream)
    output = BytesIO()
    writer.write(output)
    return base64.b64encode(output.getvalue()).decode()


@pytest.mark.asyncio
@pytest.mark.parametrize("method", ["registrar", "pdf"])
async def test_sync_is_term_scoped_and_preserves_data_on_lookup_failure(
    member, app, db, monkeypatch, method
):
    await _recreate_schedule_index(
        app.state.meilisearch_client,
        [
            {"id": f"{term}-MATH-101", "course_code": "MATH 101", "term_id": term, "term": label}
            for term, label in [("825", "Fall 2026"), ("826", "Spring 2027")]
        ],
    )

    async def fetch_schedule(self, username, password, schedule_view):
        assert schedule_view == expected_view
        return {"data": [], "student_schedule_table": f"ONLINE CLASSES<br>{code}"}

    monkeypatch.setattr(RegistrarClient, "fetch_schedule", fetch_schedule)

    async def sync(term, course_code):
        nonlocal code, expected_view
        code = course_code
        expected_view = "reg" if term == "826" else "current"
        if method == "registrar":
            return await member.client.post(
                "/registered_courses/sync",
                json={
                    "password": "test-password",
                    "term_id": term,
                    "schedule_view": "reg" if term == "826" else "current",
                },
            )
        return await member.client.post(
            "/registered_courses/sync/pdf",
            json={
                "term_id": term,
                "pdf_file": schedule_pdf(code),
            },
        )

    code = ""
    expected_view = ""
    terms = await member.client.get("/registered_courses/sync/terms")
    assert terms.status_code == 200
    assert {row["value"] for row in terms.json()} == {"825", "826"}
    fall = await sync("825", "MATH 101")
    assert fall.status_code == 200, fall.text
    fall_id = fall.json()["synced_courses"][0]["id"]
    if method == "pdf":
        mismatch = await member.client.post(
            "/registered_courses/sync/pdf",
            json={
                "term_id": "825",
                "pdf_file": schedule_pdf("MATH 101", "Personal Schedule, Spring 2027"),
            },
        )
        assert mismatch.status_code == 400, mismatch.text
        assert "The PDF is for Spring 2027" in mismatch.json()["detail"]
        confirmed = await member.client.post(
            "/registered_courses/sync/pdf",
            json={
                "term_id": "825",
                "pdf_file": schedule_pdf("MATH 101", "Personal Schedule, Fall 2026"),
            },
        )
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["synced_courses"][0]["id"] == fall_id

    async with db.begin() as session:
        session.add(
            CourseItem(
                student_course_id=fall_id,
                item_name="Midterm",
                total_weight_pct=25,
                max_score=100,
                obtained_score=90,
            )
        )
        legacy = Course(catalog_id="legacy", course_code="MATH 333", level="UG", school="SSH")
        session.add(legacy)
        await session.flush()
        session.add(StudentCourse(student_sub=member.sub, course_id=legacy.id))
        session.add(
            Course(
                catalog_id="825-KOR-101",
                catalog_term_id="825",
                course_code="KOR 101",
                term="Fall 2026",
                level="UG",
                school="SSH",
            )
        )

    spring = await sync("826", "MATH 101")
    assert spring.status_code == 200, spring.text
    assert spring.json()["synced_courses"][0]["id"] != fall_id
    repeat = await sync("825", "MATH 101")
    assert repeat.status_code == 200, repeat.text
    assert (repeat.json()["added_count"], repeat.json()["deleted_count"]) == (0, 0)

    missing = await sync("825", "MATH 999")
    assert missing.status_code == 404, missing.text
    assert "schedule catalog for term 825" in missing.json()["detail"]

    async def fail_to_write_snapshot(self, **kwargs):
        raise ValueError("snapshot write failed")

    with monkeypatch.context() as patch:
        patch.setattr(CourseRepository, "upsert_schedule", fail_to_write_snapshot)
        rollback = await sync("825", "KOR 101")
        assert rollback.status_code == 400, rollback.text
        assert rollback.json()["detail"] == "snapshot write failed"

    async with db() as session:
        courses = (
            await session.scalars(
                select(Course.catalog_id)
                .join(StudentCourse)
                .where(StudentCourse.student_sub == member.sub)
            )
        ).all()
        assert set(courses) == {"825-MATH-101", "826-MATH-101", "legacy"}
        assert (await session.scalars(select(CourseItem.item_name))).all() == ["Midterm"]
        schedules = (await session.scalars(select(StudentSchedule))).all()
        assert {row.term_value: row.preferences["classes"] for row in schedules} == {
            "825": ["MATH 101"],
            "826": ["MATH 101"],
        }

    replacement = await sync("825", "KOR 101")
    assert replacement.status_code == 200, replacement.text
    assert replacement.json()["deleted_count"] == 1
    async with db() as session:
        retained = await session.scalars(
            select(Course.catalog_id)
            .join(StudentCourse)
            .where(StudentCourse.student_sub == member.sub)
        )
        assert set(retained) == {"825-KOR-101", "826-MATH-101", "legacy"}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "phase", ["registration", "current", "ambiguous", "declared", "both_named", "different_names"]
)
async def test_automatic_sync_resolves_the_selected_term(member, app, monkeypatch, phase):
    def timetable(start, end):
        return {
            "data": [],
            "student_schedule_table": f"Monday<br>{start} {end} 7.105 MATH 101 Calculus",
        }

    fall = timetable("09:00 AM", "09:50 AM")
    spring = timetable("10:00 AM", "10:50 AM")
    if phase == "declared":
        spring = {
            "data": [],
            "student_schedule_table": "Online classes<br>MATH 101 Calculus",
            "termid": "826",
        }
    views = [spring, {"data": []}] if phase == "current" else [fall, spring]

    names = {
        "both_named": ("Spring 2027", "Spring 2027"),
        "different_names": ("Fall 2026", "Spring 2027"),
    }.get(phase, (None, None))

    async def fetch_candidates(self, username, password):
        return [
            TimetableCandidate(view, name, raw)
            for view, name, raw in zip(("current", "reg"), names, views, strict=True)
        ]

    monkeypatch.setattr(RegistrarClient, "fetch_schedule_candidates", fetch_candidates)
    await _recreate_schedule_index(
        app.state.meilisearch_client,
        [
            {
                "id": f"{term}-MATH-101",
                "term_id": term,
                "term": label,
                "course_code": "MATH 101",
                "sections": [{"days": "M", "time": hours, "room": "7.105"}],
            }
            for term, label, hours in [
                (
                    "825",
                    "Fall 2026",
                    "10:00 AM-10:50 AM" if phase == "ambiguous" else "09:00 AM-09:50 AM",
                ),
                ("826", "Spring 2027", "10:00 AM-10:50 AM"),
            ]
        ],
    )
    response = await member.client.post(
        "/registered_courses/sync", json={"term_id": "826", "password": "test-password"}
    )
    if phase == "ambiguous":
        assert response.status_code == 400, response.text
        assert "Could not verify" in response.json()["detail"]
        assert (await member.client.get("/registered_courses")).json() == []
    else:
        assert response.status_code == 200, response.text
        assert response.json()["term_value"] == "826"
        if phase != "declared":
            expected_hour = 9 if phase == "both_named" else 10
            assert response.json()["schedule"]["data"][0][0]["time"]["start"]["hh"] == expected_hour
