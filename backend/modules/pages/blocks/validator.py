"""Validate and sanitize Page content (Puck documents).

``page-blocks.schema.json`` next to this file is the source of truth for block
types, props, enums, defaults and the HTML allowlist. The same file is served
to AI clients as the block reference and is checked against the web editor's
Puck config by ``page-blocks-schema.test.ts``.

Two modes:

``editor``
    Saves from the Puck editor. Accepts every document the editor can produce:
    all block types, unknown extra props (forward compatibility), legacy
    values. Checks structure only, plus the two security rules below.
``writable``
    Saves from AI clients. New or changed blocks must be in the writable
    subset, props are typed and enum-checked, unknown props are rejected and
    missing required props are filled from defaults. Non-writable blocks that
    already exist unchanged in ``previous`` are preserved untouched.

Both modes sanitize ``format: html`` props with an allowlist. A
``format: href`` prop that uses a script scheme is replaced with an empty string
in ``editor`` mode (so an existing Page holding one can still be saved) and
rejected in ``writable`` mode. Image file names are never
resolved here; use :func:`collect_image_filenames` and check them separately.
"""

from __future__ import annotations

import copy
import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal
from urllib.parse import unquote

import nh3

Mode = Literal["editor", "writable"]

SCHEMA_PATH = Path(__file__).with_name("page-blocks.schema.json")

_MAX_ERRORS = 50
_ID_RE = re.compile(
    r"^(?P<type>[A-Za-z]+)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
)
_COLOR_RE = re.compile(r"^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,24}|(rgb|hsl)a?\([0-9 .,%/-]{1,48}\))$")
_DANGEROUS_SCHEME_RE = re.compile(r"^(javascript|vbscript|data):", re.IGNORECASE)
_STRIP_IN_URL_RE = re.compile(r"[\x00-\x20\x7f]+")  # browsers ignore these inside a scheme
_TEXT_ALIGN_RE = re.compile(r"^\s*text-align\s*:\s*(left|center|right|justify)\s*;?\s*$", re.I)
_CODE_CLASS_RE = re.compile(r"^language-[A-Za-z0-9_+#.-]{1,32}$")


@dataclass(frozen=True)
class ContentError:
    """One problem in a Page document: where it is and what to change."""

    path: str
    message: str

    def to_dict(self) -> dict[str, str]:
        return {"path": self.path, "message": self.message}


class PageContentValidationError(ValueError):
    """Raised with every problem found (capped), not just the first."""

    def __init__(self, errors: list[ContentError]):
        self.errors = errors
        shown = "; ".join(f"{e.path}: {e.message}" for e in errors[:5])
        more = f" (+{len(errors) - 5} more)" if len(errors) > 5 else ""
        super().__init__(f"Invalid page content: {shown}{more}")

    def to_list(self) -> list[dict[str, str]]:
        return [e.to_dict() for e in self.errors]


# --------------------------------------------------------------------------
# Schema + helpers
# --------------------------------------------------------------------------


@lru_cache(maxsize=1)
def load_schema() -> dict[str, Any]:
    """The parsed block schema. Treat as read-only."""
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def is_dangerous_href(value: str) -> bool:
    """True for javascript:, vbscript: and data: links.

    Mirrors ``isSafeHref`` in the web app's ``_lib/sanitize.ts`` (percent
    decoding, case-insensitive, first ``;`` segment) and is stricter in that it
    also ignores whitespace and control characters that browsers skip inside a
    scheme (``java\\tscript:``).
    """
    candidates = {value}
    try:
        candidates.add(unquote(value, errors="strict"))
    except UnicodeDecodeError:
        pass
    for candidate in candidates:
        cleaned = _STRIP_IN_URL_RE.sub("", candidate).lower().split(";")[0]
        if _DANGEROUS_SCHEME_RE.match(cleaned):
            return True
    return False


def _html_attribute_filter(tag: str, attr: str, value: str) -> str | None:
    if attr == "style":
        match = _TEXT_ALIGN_RE.match(value)
        return f"text-align: {match.group(1).lower()}" if match else None
    if attr == "class":
        return value if _CODE_CLASS_RE.match(value) else None
    if attr == "data-type":
        return value if value in ("inline-math", "block-math") else None
    if attr == "data-latex":
        return value if len(value) <= 20000 else None
    if attr == "rel":
        tokens = value.split()
        ok = tokens and all(t in ("noopener", "noreferrer", "nofollow") for t in tokens)
        return " ".join(tokens) if ok else None
    if attr == "target":
        return value if value in ("_blank", "_self") else None
    if attr == "start":
        return value if value.isdigit() and len(value) <= 6 else None
    return value


@lru_cache(maxsize=1)
def _html_policy() -> dict[str, Any]:
    cfg = load_schema()["html"]
    return {
        "tags": set(cfg["allowedTags"]),
        "attributes": {tag: set(attrs) for tag, attrs in cfg["allowedAttributes"].items()},
        "url_schemes": set(cfg["allowedUrlSchemes"]),
    }


def sanitize_html(value: str) -> str:
    """Strip everything outside the schema's HTML allowlist."""
    policy = _html_policy()
    return nh3.clean(
        value,
        tags=policy["tags"],
        attributes=policy["attributes"],
        url_schemes=policy["url_schemes"],
        attribute_filter=_html_attribute_filter,
        strip_comments=True,
        link_rel=None,  # keep the editor's own rel; _html_attribute_filter restricts it
    )


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _iter_blocks(blocks: Any):
    """Yield every block dict in a list, descending into slot props."""
    if not isinstance(blocks, list):
        return
    schema_blocks = load_schema()["blocks"]
    for block in blocks:
        if not isinstance(block, dict):
            continue
        yield block
        props = block.get("props")
        spec = schema_blocks.get(block.get("type"))
        if not isinstance(props, dict) or spec is None:
            continue
        for name, prop in spec["props"].items():
            if prop.get("type") == "slot":
                yield from _iter_blocks(props.get(name))


def _walk_all_blocks(content: Any):
    if not isinstance(content, dict):
        return
    yield from _iter_blocks(content.get("content"))
    zones = content.get("zones")
    if isinstance(zones, dict):
        for zone in zones.values():
            yield from _iter_blocks(zone)


def collect_image_filenames(content: Any) -> list[str]:
    """Distinct image file names a document references, in document order.

    Covers every ``format: image-filename`` prop (Image.image, Card.image,
    Hero.image.url). Empty values are skipped. Does not touch the database.
    """
    found: dict[str, None] = {}
    schema_blocks = load_schema()["blocks"]

    def visit(spec: dict[str, Any], value: Any) -> None:
        kind = spec.get("type")
        if kind == "string":
            if spec.get("format") == "image-filename" and isinstance(value, str) and value:
                found.setdefault(value)
        elif kind == "object" and isinstance(value, dict):
            for key, sub in spec.get("properties", {}).items():
                if key in value:
                    visit(sub, value[key])
        elif kind == "array" and isinstance(value, list):
            for item in value:
                visit(spec["items"], item)

    for block in _walk_all_blocks(content):
        props = block.get("props")
        spec = schema_blocks.get(block.get("type"))
        if not isinstance(props, dict) or spec is None:
            continue
        for name, prop in spec["props"].items():
            if name in props:
                visit(prop, props[name])
    return list(found)


# --------------------------------------------------------------------------
# Validator
# --------------------------------------------------------------------------


class _Validator:
    def __init__(self, mode: Mode, previous: Any):
        self.mode = mode
        self.errors: list[ContentError] = []
        self.schema = load_schema()
        self.limits = self.schema["document"]["limits"]
        self.blocks_spec: dict[str, Any] = self.schema["blocks"]
        self.block_count = 0
        self.seen_ids: set[str] = set()
        self.previous_blocks: dict[str, dict[str, Any]] = {}
        if isinstance(previous, dict):
            for block in _walk_all_blocks(previous):
                props = block.get("props")
                if isinstance(props, dict) and isinstance(props.get("id"), str):
                    self.previous_blocks.setdefault(props["id"], block)
        self.previous = previous if isinstance(previous, dict) else {}
        self.preserving = 0  # >0 while inside a block that is unchanged from `previous`

    @property
    def strict(self) -> bool:
        return self.mode == "writable" and self.preserving == 0

    def err(self, path: str, message: str) -> None:
        if len(self.errors) < _MAX_ERRORS:
            self.errors.append(ContentError(path, message))

    # -- document ----------------------------------------------------------

    def run(self, content: Any) -> dict[str, Any]:
        if not isinstance(content, dict):
            self.err("$", "Page content must be a JSON object with root, content and zones.")
            return {}
        try:
            size = len(json.dumps(content, separators=(",", ":")).encode("utf-8"))
        except (TypeError, ValueError):
            self.err("$", "Page content must be JSON-serializable.")
            return {}
        if size > self.limits["maxBytes"]:
            self.err(
                "$", f"Page content is {size} bytes; the maximum is {self.limits['maxBytes']}."
            )
            return {}

        out = copy.deepcopy(content)
        if self.strict:
            for key in out:
                if key not in ("root", "content", "zones"):
                    self.err(
                        f"$.{key}",
                        "Unknown top-level key; only root, content and zones are allowed.",
                    )

        self.check_root(out)
        blocks = out.get("content")
        if blocks is None and self.mode == "editor" and "content" not in out:
            pass  # a new Page is stored as {}; the editor reads that as an empty document
        elif not isinstance(blocks, list):
            self.err("$.content", "content must be a list of blocks.")
        else:
            self.check_block_list(blocks, "$.content", depth=1)
        self.check_zones(out)
        return out

    def check_root(self, doc: dict[str, Any]) -> None:
        root = doc.get("root")
        if root is None:
            return
        if not isinstance(root, dict):
            self.err("$.root", 'root must be an object like {"props": {...}}.')
            return
        props = root.get("props")
        if props is None:
            return
        if not isinstance(props, dict):
            self.err("$.root.props", "root.props must be an object.")
            return
        if not self.strict:
            return
        specs = self.schema["root"]["props"]
        for key, value in props.items():
            if key not in specs:
                if key not in self.schema["root"].get("uiOnlyProps", []):
                    self.err(
                        f"$.root.props.{key}", f"Unknown root prop. Allowed: {', '.join(specs)}."
                    )
                continue
            props[key] = self.check_value(specs[key], value, f"$.root.props.{key}")

    def check_zones(self, doc: dict[str, Any]) -> None:
        zones = doc.get("zones")
        if zones is None:
            return
        if not isinstance(zones, dict):
            self.err("$.zones", "zones must be an object.")
            return
        if self.strict:
            if zones and zones != self.previous.get("zones"):
                self.err(
                    "$.zones", "zones are not writable; use slot props such as Grid.items instead."
                )
            return
        for key, zone in zones.items():
            path = f"$.zones[{key!r}]"
            if not isinstance(zone, list):
                self.err(path, "A zone must be a list of blocks.")
            else:
                self.check_block_list(zone, path, depth=1)

    # -- blocks ------------------------------------------------------------

    def check_block_list(self, blocks: list[Any], path: str, depth: int) -> None:
        if depth > self.limits["maxDepth"]:
            self.err(path, f"Blocks are nested deeper than {self.limits['maxDepth']} levels.")
            return
        for index, block in enumerate(blocks):
            self.check_block(block, f"{path}[{index}]", depth)

    def check_block(self, block: Any, path: str, depth: int) -> None:
        if not isinstance(block, dict):
            self.err(path, 'A block must be an object like {"type": ..., "props": {...}}.')
            return
        self.block_count += 1
        if self.block_count == self.limits["maxBlocks"] + 1:
            self.err("$.content", f"The page has more than {self.limits['maxBlocks']} blocks.")
        if self.block_count > self.limits["maxBlocks"]:
            return

        block_type = block.get("type")
        props = block.get("props")
        if not isinstance(block_type, str):
            self.err(f"{path}.type", "Every block needs a string type.")
            return
        spec = self.blocks_spec.get(block_type)
        if spec is None:
            self.err(
                f"{path}.type",
                f"Unknown block type {block_type!r}. "
                f"Known types: {', '.join(sorted(self.blocks_spec))}.",
            )
            return
        if not isinstance(props, dict):
            self.err(f"{path}.props", "Every block needs a props object.")
            return
        block_id = props.get("id")
        if not isinstance(block_id, str) or not block_id:
            self.err(
                f"{path}.props.id", f"Every block needs a string id like {block_type}-<uuid4>."
            )
            return

        if self.mode == "writable":
            if block_id in self.seen_ids:
                self.err(
                    f"{path}.props.id",
                    f"Duplicate block id {block_id!r}; ids must be unique on a page.",
                )
            self.seen_ids.add(block_id)

        if self.strict and self.previous_blocks.get(block_id) == block:
            # Unchanged from what is stored: keep it exactly (old ids, legacy values,
            # non-writable types) and only apply the structural and security checks.
            self.preserving += 1
            try:
                self.check_editor_block(block, spec, path, depth)
            finally:
                self.preserving -= 1
        elif self.strict:
            for key in block:
                if key not in ("type", "props"):
                    self.err(
                        f"{path}.{key}", "Unknown key on a block; only type and props are allowed."
                    )
            self.check_writable_block(block, spec, block_type, block_id, path, depth)
        else:
            self.check_editor_block(block, spec, path, depth)

    def check_editor_block(
        self, block: dict[str, Any], spec: dict[str, Any], path: str, depth: int
    ) -> None:
        props = block["props"]
        for name, prop in spec["props"].items():
            if name in props:
                props[name] = self.check_lenient(prop, props[name], f"{path}.props.{name}", depth)

    def check_writable_block(
        self,
        block: dict[str, Any],
        spec: dict[str, Any],
        block_type: str,
        block_id: str,
        path: str,
        depth: int,
    ) -> None:
        props = block["props"]
        match = _ID_RE.match(block_id)
        if block_id not in self.previous_blocks and (
            not match or match.group("type") != block_type
        ):
            self.err(
                f"{path}.props.id",
                f"New blocks need an id like {block_type}-<uuid4>, got {block_id!r}.",
            )

        if not spec["writable"]:
            self.err(
                f"{path}.type",
                f"{block_type} cannot be created or changed here. Writable blocks: "
                f"{', '.join(sorted(n for n, s in self.blocks_spec.items() if s['writable']))}. "
                "Existing blocks of this type must be left unchanged.",
            )
            return

        for name in props:
            if name != "id" and name not in spec["props"]:
                self.err(
                    f"{path}.props.{name}",
                    f"Unknown prop for {block_type}. Allowed: {', '.join(sorted(spec['props']))}.",
                )
        for name, prop in spec["props"].items():
            if prop.get("legacy"):
                if name in props:
                    self.err(f"{path}.props.{name}", "Legacy prop; do not write it.")
                continue
            if name in props:
                props[name] = self.check_value(prop, props[name], f"{path}.props.{name}", depth)
            elif name in spec["required"] and "default" in prop:
                props[name] = copy.deepcopy(prop["default"])
            elif prop.get("type") == "slot" and name in spec["required"]:
                props[name] = []

    # -- values ------------------------------------------------------------

    def check_lenient(self, prop: dict[str, Any], value: Any, path: str, depth: int) -> Any:
        """Editor mode: structure, html and href only."""
        kind = prop.get("type")
        if value is None:
            return value
        if kind == "slot":
            if not isinstance(value, list):
                self.err(path, "A slot must be a list of blocks.")
            else:
                self.check_block_list(value, path, depth + 1)
            return value
        if kind == "string":
            fmt = prop.get("format")
            if fmt in ("html", "href"):
                if not isinstance(value, str):
                    self.err(path, f"Expected a string ({fmt}).")
                elif fmt == "html":
                    return sanitize_html(value)
                elif is_dangerous_href(value):
                    if self.mode == "editor":
                        # An existing Page may already hold such a link; neutralize it
                        # so the editor can still save the rest of the document.
                        return ""
                    self.err(
                        path, "Unsafe link: javascript:, vbscript: and data: URLs are not allowed."
                    )
            return value
        if kind == "object" and isinstance(value, dict):
            for key, sub in prop.get("properties", {}).items():
                if key in value:
                    value[key] = self.check_lenient(sub, value[key], f"{path}.{key}", depth)
        elif kind == "array" and isinstance(value, list):
            for i, item in enumerate(value):
                value[i] = self.check_lenient(prop["items"], item, f"{path}[{i}]", depth)
        return value

    def check_value(self, prop: dict[str, Any], value: Any, path: str, depth: int = 1) -> Any:
        """Writable mode: full type, enum, range and format checks."""
        kind = prop["type"]
        if kind == "slot":
            if not isinstance(value, list):
                self.err(path, "A slot must be a list of blocks.")
            else:
                self.check_block_list(value, path, depth + 1)
            return value
        if kind == "string":
            return self.check_string(prop, value, path)
        if kind in ("integer", "number"):
            if not _is_number(value) or (kind == "integer" and value != int(value)):
                self.err(
                    path,
                    f"Expected {'an integer' if kind == 'integer' else 'a number'}, got {value!r}.",
                )
                return value
            if "enum" in prop and value not in prop["enum"]:
                self.err(path, f"Must be one of {prop['enum']}, got {value!r}.")
            if "minimum" in prop and value < prop["minimum"]:
                self.err(path, f"Must be at least {prop['minimum']}, got {value!r}.")
            if "maximum" in prop and value > prop["maximum"]:
                self.err(path, f"Must be at most {prop['maximum']}, got {value!r}.")
            return value
        if kind == "boolean":
            if not isinstance(value, bool):
                self.err(path, f"Expected true or false, got {value!r}.")
            return value
        if kind == "object":
            if not isinstance(value, dict):
                self.err(path, "Expected an object.")
                return value
            subs = prop.get("properties", {})
            for key in value:
                if key not in subs:
                    self.err(f"{path}.{key}", f"Unknown key. Allowed: {', '.join(subs)}.")
            for key, sub in subs.items():
                if key in value:
                    value[key] = self.check_value(sub, value[key], f"{path}.{key}", depth)
            return value
        if kind == "array":
            if not isinstance(value, list):
                self.err(path, "Expected a list.")
                return value
            if len(value) < prop.get("minItems", 0):
                self.err(path, f"Needs at least {prop['minItems']} item(s).")
            if "maxItems" in prop and len(value) > prop["maxItems"]:
                self.err(path, f"Allows at most {prop['maxItems']} item(s).")
            for i, item in enumerate(value):
                value[i] = self.check_value(prop["items"], item, f"{path}[{i}]", depth)
            return value
        self.err(path, f"Schema bug: unsupported prop type {kind!r}.")  # pragma: no cover
        return value

    def check_string(self, prop: dict[str, Any], value: Any, path: str) -> Any:
        if not isinstance(value, str):
            self.err(path, f"Expected a string, got {type(value).__name__}.")
            return value
        if "enum" in prop and value not in prop["enum"]:
            self.err(path, f"Must be one of {prop['enum']}, got {value!r}.")
            return value
        if "maxLength" in prop and len(value) > prop["maxLength"]:
            self.err(path, f"Too long ({len(value)} characters; maximum {prop['maxLength']}).")
            return value
        if "pattern" in prop and not re.match(prop["pattern"], value):
            self.err(path, f"Does not match the required format {prop['pattern']!r}.")
        fmt = prop.get("format")
        if fmt == "html":
            return sanitize_html(value)
        if fmt == "href" and is_dangerous_href(value):
            self.err(path, "Unsafe link: javascript:, vbscript: and data: URLs are not allowed.")
        elif fmt == "color" and value and not _COLOR_RE.match(value):
            self.err(path, f"Not a valid color: {value!r}. Use hex, rgb()/hsl() or a color name.")
        elif (
            fmt == "image-filename"
            and value
            and ("://" in value or value.startswith("/") or ".." in value or "\\" in value)
        ):
            self.err(path, "Images are stored as uploaded file names, not URLs or paths.")
        return value


def validate_page_content(
    content: Any,
    *,
    mode: Mode,
    previous: Any = None,
) -> dict[str, Any]:
    """Validate ``content`` and return a cleaned deep copy.

    ``mode`` is ``"editor"`` or ``"writable"`` (see module docstring).
    ``previous`` is the stored document; in writable mode it lets non-writable
    blocks that are unchanged pass through. The input is never mutated.

    Raises :class:`PageContentValidationError` listing every problem with a
    JSON path (``$.content[2].props.items[0].props.href``) and a message.
    """
    if mode not in ("editor", "writable"):
        raise ValueError(f"Unknown mode {mode!r}")
    validator = _Validator(mode, previous)
    cleaned = validator.run(content)
    if validator.errors:
        raise PageContentValidationError(validator.errors)
    return cleaned
