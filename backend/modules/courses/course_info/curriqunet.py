"""Read the catalogue and syllabus reports available to anonymous viewers."""

import re
from collections import defaultdict
from urllib.parse import parse_qs, urljoin, urlsplit

import httpx
from bs4 import BeautifulSoup

from .catalog import CurriculumRecord, Syllabus, SyllabusSection, normalize_code

ORIGIN = "https://nukz.curriqunet.com"
USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64; rv:161.0) Gecko/20100101 Firefox/161.0"
COLUMNS = ("873-2330", "888-2252", "872-2253", "ProposalType-1", "status-1")
DESCRIPTION_LANGUAGES = {"english": "en", "kazakh": "kk", "russian": "ru"}


async def search(client: httpx.AsyncClient, code: str, page: int, size: int) -> dict:
    data = {
        "options[pagesize]": str(size),
        "options[page]": str(page),
        "options[titleFilter]": code,
        "options[entityTypeId]": "1",
        "options[filterScope]": "0",
        "options[sortAscendingFlag]": "1",
        "options[sortDirection]": "1",
        "options[clientEntityTypeId]": "1",
        "options[clientEntitySubTypeId]": "",
        "options[filterByUser]": "0",
    }
    for index, column in enumerate(COLUMNS):
        data[f"options[DisplayColumns][{index}][id]"] = f"field-check-field-{column}"
        data[f"options[DisplayColumns][{index}][location]"] = "1"
    response = await client.post(
        f"{ORIGIN}/Search/NewSearch",
        data=data,
        headers={
            "Accept": "application/json",
            "Origin": ORIGIN,
            "Referer": f"{ORIGIN}/",
            "X-Requested-With": "XMLHttpRequest",
        },
    )
    response.raise_for_status()
    result = response.json()
    if (
        not isinstance(result, dict)
        or not isinstance(result.get("TotalRows"), int)
        or not isinstance(result.get("results"), list)
    ):
        raise ValueError("Unexpected CurrIQunet search response")
    return result


async def active_courses(client: httpx.AsyncClient, code: str = "") -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = defaultdict(list)
    seen = set()
    page = 0
    size = 50
    expected = None
    while True:
        result = await search(client, code, page, size)
        total, rows = result["TotalRows"], result["results"]
        if expected is not None and expected != total:
            raise ValueError("CurrIQunet catalogue changed during pagination")
        expected = total
        for row in rows:
            entity_id = row["EntityId"]
            if entity_id in seen:
                raise ValueError(f"Repeated CurrIQunet row {entity_id}")
            seen.add(entity_id)
            key = normalize_code(f"{row.get('SubjectCode', '')} {row.get('CourseNumber', '')}")
            if row.get("StatusTitle") == "Active" and key and (not code or code == key):
                grouped[key].append(row)
        if len(seen) == total:
            return grouped
        if not rows or len(seen) > total:
            raise ValueError("Incomplete CurrIQunet catalogue")
        page += 1


def validate_report_url(url: str, *, entity_id: int | None = None) -> None:
    parts = urlsplit(url)
    query = parse_qs(parts.query)
    report = re.fullmatch(r"/DynamicReports/AllFieldsReportByEntity/(\d+)", parts.path)
    if (
        f"{parts.scheme}://{parts.netloc}" != ORIGIN
        or report is None
        or (entity_id is not None and int(report[1]) != entity_id)
        or query.get("entityType") != ["Course"]
        or len(query.get("reportId", [])) != 1
    ):
        raise ValueError("Unexpected CurrIQunet report URL")


def report_url(row: dict) -> str:
    reports = [
        report
        for report in row.get("MetaReports", [])
        if report.get("Title") == "Course Specification Report"
    ]
    if len(reports) != 1:
        raise ValueError("Expected one Course Specification Report")
    link = BeautifulSoup(reports[0]["Url"], "html.parser").find("a", href=True)
    if link is None:
        raise ValueError("Missing report link")
    url = urljoin(ORIGIN, link["href"])
    validate_report_url(url, entity_id=row["EntityId"])
    return url


def parse_report(content: str, code: str) -> Syllabus:
    soup = BeautifulSoup(content, "html.parser")
    body = soup.select_one(".report-body")
    heading = body.select_one(".querytext-result-row h3") if body else None
    header_code = heading.get_text(" ", strip=True).partition(" - ")[0] if heading else ""
    if body is None or normalize_code(header_code) != code:
        raise ValueError(f"Report heading does not match {code}")
    for tag in body.select("script, style"):
        tag.decompose()

    syllabus = Syllabus()
    for section in body.find_all("div", recursive=False):
        heading = section.find("h3")
        title = heading.get_text(" ", strip=True) if heading else ""
        if not title or heading is None or heading.find_parent(class_="field-value"):
            continue
        entries = []
        for field in section.select(".meta-field"):
            label = field.select_one(".field-label")
            value = field.select_one(".field-value")
            if not value:
                continue
            name = label.get_text(" ", strip=True).rstrip(":") if label else ""
            text = value.get_text(" ", strip=True)
            if not text:
                continue
            if name.startswith("Course Description - "):
                language = name.rsplit(" - ", 1)[-1].lower()
                syllabus.descriptions[DESCRIPTION_LANGUAGES.get(language, language)] = text
            else:
                entries.append(f"{name}: {text}" if name else text)
        if entries:
            syllabus.sections.append(SyllabusSection(title=title, entries=entries))
    if not syllabus.descriptions:
        raise ValueError(f"Report has no course description for {code}")
    return syllabus


async def fetch_record(client: httpx.AsyncClient, code: str, row: dict) -> CurriculumRecord:
    url = report_url(row)
    response = await client.get(url, headers={"Accept": "text/html"})
    response.raise_for_status()
    return CurriculumRecord(
        code=code,
        title=row["Title"],
        source_url=url,
        source_updated=row.get("LastUpdated"),
        syllabus=parse_report(response.text, code),
    )
