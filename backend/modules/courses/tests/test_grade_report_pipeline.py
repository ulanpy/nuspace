from backend.modules.courses.csv_parsers.run_pipeline import (
    join_with_schedule,
    load_schedule,
    parse_grade_text,
    pick_section_letter,
)


def test_schedule_preserves_spaces_in_multiline_faculty(tmp_path) -> None:
    path = tmp_path / "schedule.csv"
    path.write_text(
        'Spring 2026\nExported\nCourse Abbr,S/T,Course Title,Faculty\n'
        'ELCE 305,1L,Algorithms,"Ainur\nRakhymbay"\n',
        encoding="utf-8",
    )
    assert load_schedule(path)[0]["Faculty"] == "Ainur Rakhymbay"


def test_section_number_does_not_match_longer_number() -> None:
    rows = [{"S/T": "10S", "Faculty": "Professor 10", "Course Title": "Ethics"}]
    assert pick_section_letter(rows, "1", "Ethics") == (None, None, None)
    assert pick_section_letter(rows, "10", "Ethics") == ("10S", "Professor 10", "Ethics")


def test_ambiguous_section_does_not_guess() -> None:
    rows = [
        {"S/T": "1S", "Faculty": "Professor A", "Course Title": "Ethics"},
        {"S/T": "1S", "Faculty": "Professor B", "Course Title": "Ethics"},
    ]
    assert pick_section_letter(rows, "1", "Ethics") == (None, None, None)


def test_laboratory_report_links_to_laboratory_course() -> None:
    grade = {
        "course_code": "ELCE 202",
        "course_title": "Lab Digital Logic Design Laboratory",
        "section": "1",
    }
    schedule = [
        {
            "Course Abbr": "ELCE 202",
            "S/T": "1L",
            "Faculty": "Lecturer",
            "Course Title": "Digital Logic Design",
        },
        {
            "Course Abbr": "ELCE 202L",
            "S/T": "1Lb",
            "Faculty": "Lab instructor",
            "Course Title": "Digital Logic Design Laboratory",
        },
    ]
    (result,) = join_with_schedule([grade], schedule, "SP2026")
    assert (result["course_code"], result["section"], result["faculty"]) == (
        "ELCE 202L",
        "1Lb",
        "Lab instructor",
    )


def test_parser_preserves_missing_withdrawal_column_as_none() -> None:
    rows = parse_grade_text(
        "CSCI 111 Web Programming and Problem Solving 1 32 2.79 0.72 3.0 "
        "12.5 56.2 25.0 6.2 0.0 0.0 0.0 0.0 32"
    )

    assert len(rows) == 1
    assert rows[0]["letters_count"] == "32"
    assert rows[0]["pct_W_AW"] is None


def test_parser_preserves_reported_zero_withdrawal_rate() -> None:
    rows = parse_grade_text(
        "CSCI 111 Web Programming and Problem Solving 1 32 2.79 0.72 3.0 "
        "12.5 56.2 25.0 6.2 0.0 0.0 0.0 0.0 0.0 32"
    )

    assert len(rows) == 1
    assert rows[0]["pct_W_AW"] == "0.0"
