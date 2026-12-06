import re
from datetime import time


def parse_catalog_time(value: str | None) -> tuple[time, time] | None:
    """Parse catalog times such as ``03:00 PM-05:50 PM``."""
    if not value:
        return None
    match = re.search(
        r"(\d{1,2}):(\d{2})\s*(AM|PM)\s*-\s*(\d{1,2}):(\d{2})\s*(AM|PM)",
        value,
        flags=re.IGNORECASE,
    )
    if not match:
        return None

    def parse_clock(hour: str, minute: str, marker: str) -> time:
        parsed_hour = int(hour)
        if marker.upper() == "PM" and parsed_hour != 12:
            parsed_hour += 12
        elif marker.upper() == "AM" and parsed_hour == 12:
            parsed_hour = 0
        return time(parsed_hour, int(minute))

    return parse_clock(*match.groups()[:3]), parse_clock(*match.groups()[3:])


def find_catalog_section(
    *,
    hit: dict | None,
    weekday: int,
    start_time: time,
    end_time: time,
    location: str,
) -> dict | None:
    """Find the catalog section corresponding to one personal timetable block."""
    if not hit:
        return None
    weekday_tokens = ("M", "T", "W", "R", "F", "S", "U")
    wanted_day = weekday_tokens[weekday]
    wanted_room = re.sub(r"\s+", "", location).upper()
    for section in hit.get("sections") or []:
        days = str(section.get("days") or "").upper().split()
        if wanted_day not in days:
            continue
        section_time = parse_catalog_time(section.get("time"))
        if section_time != (start_time, end_time):
            continue
        section_room = re.sub(r"\s+", "", str(section.get("room") or "")).upper()
        if wanted_room and wanted_room not in section_room:
            continue
        return section
    return None
