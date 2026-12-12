from types import SimpleNamespace

from backend.modules.courses.statistics.course_reports import (
    available_grade_terms,
    report_order_key,
)


def _report(id: int, term: str | None, section: str | None):
    return SimpleNamespace(id=id, term=term, section=section)


def test_grade_reports_sort_term_newest_first_then_section() -> None:
    reports = [
        _report(1, "FA2023", "01"),
        _report(2, "SP2025", "10"),
        _report(3, "SP2025", "2"),
        _report(4, "FA2025", "01"),
        _report(5, None, "01"),
        _report(6, "SU2025", "01"),
    ]
    ordered = sorted(reports, key=report_order_key)
    assert [r.id for r in ordered] == [4, 6, 3, 2, 1, 5]


def test_available_grade_terms_newest_first() -> None:
    reports = [_report(1, "FA2023", None), _report(2, "FA2025", None), _report(3, "SP2024", None)]
    assert available_grade_terms(reports) == ["FA2025", "SP2024", "FA2023"]
