import json
import re
import time
from dataclasses import dataclass
from typing import Any

import httpx
from backend.modules.courses.registrar.http import (
    ensure_registrar_response,
    registrar_unavailable_from_request_error,
)
from backend.modules.courses.registrar.schemas import ScheduleView
from httpx import Cookies

HOST = "https://registrar.nu.edu.kz"
LOGIN_PATH = "/index.php"
SCHEDULE_HTML_PATH = "/my-registrar/personal-schedule"
SCHEDULE_JSON_PATH = "/my-registrar/personal-schedule/json"


@dataclass(frozen=True)
class TimetableCandidate:
    view: ScheduleView
    term_name: str | None
    raw: dict[str, Any]


class RegistrarClient:
    """
    HTTP client for interacting with NU registrar system.

    Provides async context manager interface for authenticated requests to fetch
    student schedule data. Handles login authentication and session management
    automatically.

    Args:
        verify_ssl: Whether to verify SSL certificates (default: False for registrar)
        timeout: Request timeout in seconds (default: 30.0)
    """

    def __init__(self, *, verify_ssl: bool = False, timeout: float = 30.0) -> None:
        self.verify_ssl = verify_ssl
        self.timeout = timeout
        self._client: httpx.AsyncClient | None = None

    async def __aenter__(self) -> "RegistrarClient":
        await self._ensure_client()
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def _ensure_client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=HOST,
                timeout=self.timeout,
                verify=self.verify_ssl,
            )
            self._client.cookies.set("has_js", "1", domain="registrar.nu.edu.kz")
        return self._client

    async def login(self, username: str, password: str) -> None:
        client = await self._ensure_client()
        payload = {
            "name": username,
            "pass": password,
            "form_build_id": "form-tFAqQhbP6TRrM1eFFrnkFOGsb2ExDtyBNHcywT3RB8s",
            "form_id": "user_login",
            "op": "Log in",
        }
        try:
            response = await client.post(
                LOGIN_PATH,
                params={"q": "user/login"},
                data=payload,
                headers={"Content-Type": "application/x-www-form-urlencoded"},
                follow_redirects=True,
            )
        except httpx.RequestError as exc:
            raise registrar_unavailable_from_request_error(exc) from exc
        ensure_registrar_response(response)

        cookies: Cookies = client.cookies
        if not any(cookie for cookie in cookies.jar if cookie.name == "AUTHSSL"):
            raise ValueError("Invalid registrar credentials")

    async def _get_schedule_access(self) -> dict[str, Any]:
        """
        Read Drupal personalSchedule.access flags from the HTML page.

        Known keys:
          - current: published/active personal timetable for the term
          - reg: registration timetable tab

        ``access[type] == 1`` means only that the tab can be requested. It
        does not indicate a registration window or guarantee that the tab has
        rows; both ``current`` and ``reg`` can be available at once.
        """
        settings = await self._get_personal_schedule_settings()
        access = settings.get("access")
        return access if isinstance(access, dict) else {}

    async def _get_personal_schedule_settings(self) -> dict[str, Any]:
        client = await self._ensure_client()
        try:
            response = await client.get(SCHEDULE_HTML_PATH)
        except httpx.RequestError as exc:
            raise registrar_unavailable_from_request_error(exc) from exc
        ensure_registrar_response(response)
        html = response.text
        marker = "jQuery.extend(Drupal.settings, "
        if marker not in html:
            return {}
        try:
            payload = html.split(marker, 1)[1].split("})", 1)[0] + "}"
            data = json.loads(payload)
            settings = data["personalSchedule"]
            return settings if isinstance(settings, dict) else {}
        except (json.JSONDecodeError, KeyError, IndexError, TypeError):
            return {}

    @staticmethod
    def _schedule_entry_count(payload: dict[str, Any] | list[Any]) -> int:
        entries = payload if isinstance(payload, list) else payload.get("data", [])
        return len(entries) if isinstance(entries, list) else 0

    async def _get_schedule(self, schedule_type: str) -> dict[str, Any]:
        client = await self._ensure_client()
        try:
            response = await client.get(
                SCHEDULE_JSON_PATH,
                params={
                    "method": "getTimetable",
                    "type": schedule_type,
                    "page": 1,
                    "start": 0,
                    "limit": 50,
                },
            )
        except httpx.RequestError as exc:
            raise registrar_unavailable_from_request_error(exc) from exc
        ensure_registrar_response(response)
        return response.json()

    async def _get_student_schedule_table(self, schedule_type: str) -> Any:
        """Fetch Registrar's rendered schedule table, including Online classes."""
        client = await self._ensure_client()
        try:
            response = await client.get(
                SCHEDULE_JSON_PATH,
                params={
                    "_dc": str(int(time.time() * 1000)),
                    "method": "drawStudentSchedule",
                    "type": schedule_type,
                },
            )
        except httpx.RequestError as exc:
            raise registrar_unavailable_from_request_error(exc) from exc
        ensure_registrar_response(response)
        try:
            return response.json()
        except json.JSONDecodeError:
            return response.text

    async def fetch_schedule(
        self, username: str, password: str, schedule_view: ScheduleView | None = None
    ) -> dict[str, Any]:
        """
        Fetch personal timetable.

        Strategy:
          1. During registration/add-drop, a non-empty ``reg`` payload is the
             upcoming/current term while ``current`` can still be the prior term.
          2. Outside that window ``reg`` is empty even when its tab is available,
             so fall back to ``current``.
          3. Fetch ``drawStudentSchedule`` for the selected type as well. Its
             rendered table contains TBA/Online classes omitted by getTimetable.
          4. Access flags are request guards only; payload row count chooses the
             schedule type.
        """
        await self.login(username=username, password=password)
        access = await self._get_schedule_access()

        # A non-empty registration view wins during registration/add-drop.
        if schedule_view is not None:
            if schedule_view == "reg" and access.get("reg") != 1:
                raise ValueError(
                    "Registrar does not expose a registration schedule for this account"
                )
            schedule_type = schedule_view
            primary = await self._get_schedule(schedule_type)
        elif access.get("reg") == 1:
            registration = await self._get_schedule("reg")
            if self._schedule_entry_count(registration) > 0:
                schedule_type = "reg"
                primary = registration
            else:
                schedule_type = "current"
                primary = await self._get_schedule(schedule_type)
        else:
            schedule_type = "current"
            primary = await self._get_schedule(schedule_type)

        return await self._with_schedule_table(schedule_type, primary)

    async def fetch_schedule_candidates(
        self, username: str, password: str
    ) -> list[TimetableCandidate]:
        await self.login(username=username, password=password)
        settings = await self._get_personal_schedule_settings()
        access = settings.get("access")
        term_fields: dict[ScheduleView, str] = {"current": "curTermName", "reg": "regTermName"}
        candidates = []
        for view, field in term_fields.items():
            if view == "reg" and (not isinstance(access, dict) or access.get(view) != 1):
                continue
            name = settings.get(field)
            candidates.append(
                TimetableCandidate(
                    view=view,
                    term_name=name.strip() if isinstance(name, str) and name.strip() else None,
                    raw=await self._with_schedule_table(view, await self._get_schedule(view)),
                )
            )
        return candidates

    async def _with_schedule_table(self, schedule_type: str, primary: Any) -> dict[str, Any]:
        table = await self._get_student_schedule_table(schedule_type)
        if isinstance(primary, dict):
            return {**primary, "student_schedule_table": table}
        return {"data": primary, "student_schedule_table": table}

    async def fetch_unofficial_transcript_raw(
        self, username: str, password: str
    ) -> tuple[str, Any]:
        """
        Fetch unofficial transcript payload directly from registrar.
        Returns tuple of (content_type, payload) where payload is JSON (dict)
        or raw bytes (e.g., PDF). Caller decides how to parse.
        """
        await self.login(username=username, password=password)
        client = await self._ensure_client()
        try:
            resp = await client.get(
                "/my-registrar/unofficial-transcript/json",
                params={"method": "getData", "_dc": str(int(time.time() * 1000))},
            )
        except httpx.RequestError as exc:
            raise registrar_unavailable_from_request_error(exc) from exc
        ensure_registrar_response(resp)
        content_type = resp.headers.get("Content-Type", "").lower()
        if "application/json" in content_type or "text/json" in content_type:
            return "json", resp.json()
        return content_type or "application/octet-stream", resp.content

    async def fetch_unofficial_transcript_pdf(self, username: str, password: str) -> bytes:
        """
        Fetch unofficial transcript as PDF bytes. Handles HTML wrapper that links to PDF.
        """
        await self.login(username=username, password=password)
        client = await self._ensure_client()
        try:
            resp = await client.get(
                "/my-registrar/unofficial-transcript/json",
                params={"method": "getData", "_dc": str(int(time.time() * 1000))},
            )
        except httpx.RequestError as exc:
            raise registrar_unavailable_from_request_error(exc) from exc
        ensure_registrar_response(resp)
        content_type = resp.headers.get("Content-Type", "").lower()
        body = resp.content

        if "pdf" in content_type or body.lstrip().startswith(b"%PDF"):
            return body

        # HTML page containing a link to the PDF render endpoint.
        text = ""
        try:
            text = body.decode("utf-8", errors="ignore")
        except Exception:
            pass

        if text:
            m = re.search(
                r'(?:href|src)="([^"]*transcriptRenderDocumentPDF[^"]+)"',
                text,
                re.IGNORECASE,
            )
            if m:
                url = m.group(1)
                # Support both absolute and relative links.
                try:
                    pdf_resp = await client.get(url)
                except httpx.RequestError as exc:
                    raise registrar_unavailable_from_request_error(exc) from exc
                ensure_registrar_response(pdf_resp)
                pdf_ct = pdf_resp.headers.get("Content-Type", "").lower()
                if "pdf" in pdf_ct or pdf_resp.content.lstrip().startswith(b"%PDF"):
                    return pdf_resp.content

        raise ValueError("Could not retrieve transcript PDF (unexpected response)")
