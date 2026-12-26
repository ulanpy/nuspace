"""`page_content_text` must match the TS `pageContentText` on the shared golden fixtures."""

import hashlib
import json
from pathlib import Path

import pytest
from backend.modules.pages.content_text import page_content_text

FIXTURES_PATH = (
    Path(__file__).resolve().parents[4]
    / "web/src/components/shared/page-editor/blocks/_lib/content-text.fixtures.json"
)
FIXTURES = json.loads(FIXTURES_PATH.read_text(encoding="utf-8"))


def _expand(spec: dict) -> dict:
    """Build a large input from a small `generate` spec (same rules as the TS test)."""
    if spec["kind"] == "repeat_text":
        return {"text": spec["unit"] * spec["count"] + spec.get("suffix", "")}
    if spec["kind"] == "repeat_items":
        return {"items": [spec["unit"]] * spec["count"]}
    raise AssertionError(f"unknown generator kind: {spec['kind']}")


def _utf16_units(text: str) -> bytes:
    return text.encode("utf-16-le", "surrogatepass")


def _utf16_slice(text: str, start: int | None, stop: int | None) -> str:
    """`text.slice(start, stop)` in JS, which counts UTF-16 code units."""
    units = _utf16_units(text)
    sliced = units[
        (start * 2 if start is not None else None) : (stop * 2 if stop is not None else None)
    ]
    return sliced.decode("utf-16-le", "surrogatepass")


@pytest.mark.parametrize("case", FIXTURES, ids=[c["name"] for c in FIXTURES])
def test_matches_golden_fixture(case: dict) -> None:
    if "generate" not in case:
        assert page_content_text(case["page_content"]) == case["expected"]
        return
    result = page_content_text(_expand(case["generate"]))
    # Lengths and head/tail are UTF-16 code units, like JS `length` and `slice`.
    assert len(_utf16_units(result)) // 2 == case["expected_length"]
    assert hashlib.sha256(result.encode("utf-8")).hexdigest() == case["expected_sha256"]
    assert _utf16_slice(result, 0, 40) == case["expected_head"]
    assert _utf16_slice(result, -40, None) == case["expected_tail"]
