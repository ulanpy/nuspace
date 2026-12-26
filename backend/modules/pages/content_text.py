"""Plain-text extraction from Puck page content, for search.

Exact port of `pageContentText` in
`web/src/components/shared/page-editor/blocks/_lib/content-text.ts`. Both
implementations are checked against the shared golden fixtures in
`content-text.fixtures.json` next to the TS file; change them together.
"""

import re
from typing import Any

CONTENT_TEXT_MAX_LENGTH = 100_000

# JS `\s` / `String.prototype.trim` whitespace. Python's `\s` differs (it
# matches \x1c-\x1f and \x85, and not \ufeff), so spell the set out.
_WS = "\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
_WS_RUN = re.compile(f"[{_WS}]+")
_NON_WS = f"[^{_WS}]"

# ASCII flag: JS `\b`, `\d` and case-insensitivity are ASCII-only here.
_LATEX = re.compile(
    r'<(?:span|div)\b[^>]*\bdata-latex="([^"]*)"[^>]*>(?:</(?:span|div)>)?',
    re.IGNORECASE | re.ASCII,
)
_TAG = re.compile(r"<[^>]*>")
_ENTITY = re.compile(r"&(?:amp|lt|gt|quot|#39|nbsp);")
_ENTITIES = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&nbsp;": " ",
}

_SKIPPED_KEYS = frozenset(
    {
        "id",
        "type",
        "className",
        "style",
        "href",
        "buttonHref",
        "src",
        "url",
        "icon",
        "iconPosition",
        "color",
        "background",
        "backgroundColor",
        "textColor",
        "accentColor",
        "fontFamily",
        "borderRadius",
        "contentWidth",
        "radius",
        "variant",
        "tone",
        "width",
        "thickness",
        "align",
        "justify",
        "direction",
        "size",
        "layout",
        "gap",
        "aspectRatio",
        "focalPoint",
        "fit",
        "wrap",
        "language",
        "theme",
        "showLineNumbers",
        "showHeader",
        "striped",
        "bordered",
        "compact",
        "alignments",
    }
)

# Values that are styling or addresses: colors, CSS functions, URLs, lengths.
_NON_TEXT_VALUE = re.compile(
    r"(#[0-9a-f]{3,8}"
    r"|(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color-mix|color|var|calc|min|max"
    r"|clamp|url|linear-gradient|radial-gradient|conic-gradient)\(.*\)"
    rf"|(https?:|mailto:|/){_NON_WS}*"
    r"|-?\d+(\.\d+)?(px|rem|em|%|vh|vw|fr)?)\Z",
    re.IGNORECASE | re.ASCII,
)

_ARRAY_INDEX = re.compile(r"(?:0|[1-9][0-9]*)\Z")


def strip_html(value: str) -> str:
    """Text of an HTML string; keeps `data-latex` formulas, drops tags, decodes common entities."""
    value = _LATEX.sub(lambda m: f" {m.group(1)} ", value)
    value = _TAG.sub(" ", value)
    return _ENTITY.sub(lambda m: _ENTITIES[m.group(0)], value)


def _js_key_order(obj: dict) -> list[str]:
    """Own-property order of a JS object: array-index keys ascending, then insertion order."""
    indexed = [k for k in obj if _ARRAY_INDEX.match(k) and int(k) < 2**32 - 1]
    indexed.sort(key=int)
    seen = set(indexed)
    return indexed + [k for k in obj if k not in seen]


def _collect(value: Any, out: list[str]) -> None:
    if isinstance(value, str):
        text = _WS_RUN.sub(" ", strip_html(value)).strip(_WS)
        if text and not _NON_TEXT_VALUE.match(text):
            out.append(text)
    elif isinstance(value, list):
        for item in value:
            _collect(item, out)
    elif isinstance(value, dict):
        for key in _js_key_order(value):
            if key not in _SKIPPED_KEYS:
                _collect(value[key], out)


def _truncate_utf16(text: str, limit: int) -> str:
    """`text.slice(0, limit)` in JS, which counts UTF-16 code units, not code points."""
    if len(text) <= limit // 2 and text.isascii():
        return text
    units = text.encode("utf-16-le", "surrogatepass")
    if len(units) <= limit * 2:
        return text
    cut = units[: limit * 2]
    # JS would leave a lone high surrogate when the cap splits a pair; that
    # cannot be stored as UTF-8, so drop it.
    if 0xD800 <= int.from_bytes(cut[-2:], "little") <= 0xDBFF:
        cut = cut[:-2]
    return cut.decode("utf-16-le", "surrogatepass")


def page_content_text(page_content: dict | None) -> str:
    """The text inside a Puck document, for search, capped at `CONTENT_TEXT_MAX_LENGTH`."""
    out: list[str] = []
    _collect(page_content, out)
    return _truncate_utf16(" ".join(out), CONTENT_TEXT_MAX_LENGTH)
