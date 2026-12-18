"""`page_content_text` must match the TS `pageContentText` on the shared golden fixtures."""

import json
from pathlib import Path

import pytest
from backend.modules.pages.content_text import page_content_text

FIXTURES_PATH = (
    Path(__file__).resolve().parents[4]
    / "web/src/components/shared/page-editor/blocks/_lib/content-text.fixtures.json"
)
FIXTURES = json.loads(FIXTURES_PATH.read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", FIXTURES, ids=[c["name"] for c in FIXTURES])
def test_matches_golden_fixture(case: dict) -> None:
    assert page_content_text(case["page_content"]) == case["expected"]
