"""Apply targeted edit operations to a Page document (pure Python, no I/O).

AI clients send a short list of operations instead of the whole document, so
unrelated blocks, ids and media are preserved. :func:`apply_operations` works
on a deep copy, applies the operations in order and is all-or-nothing: the
first invalid operation raises :class:`PageOperationError` and nothing is
returned.

This module does **not** validate values. The caller runs
``validate_page_content(result.content, mode="writable", previous=original)``
afterwards. The engine only checks what it needs to be able to edit the tree
(ids, slots, indexes, shapes) and a few things that give an AI a clearer error
than the validator would (unknown props, non-writable types).

Operations (every one is a dict with ``op``):

``update_props``  ``{op, id, props}``
    Shallow-merge ``props`` into the block with that id. ``id`` and ``type``
    cannot change and slot props (Grid/Flex ``items``) cannot be replaced; use
    ``insert_block`` / ``move_block`` / ``remove_block`` for children. A
    ``null`` value removes the prop if it is optional (not listed in the block's
    ``required`` in the schema); for a required prop it is an error, set a
    value instead. Unknown props are rejected.
``insert_block``  ``{op, block: {type, props}, parent_id, slot, index}``
    ``parent_id`` null inserts into the top-level ``content``; otherwise
    ``slot`` is required and must be a slot prop of the parent. ``index`` null
    appends, else ``0 <= index <= len(list)`` (out of range is an error, not
    clamped). The server assigns ``props.id = "<Type>-<uuid4>"`` to the block
    and every nested block (client ids are overwritten) and fills missing props
    from the schema defaults.
``move_block``  ``{op, id, parent_id, slot, index}``
    Same destination rules as insert. ``index`` is the position in the target
    list after the block has been taken out of its old place. A block cannot be
    moved into itself or its own descendants.
``remove_block``  ``{op, id}``
    Removes the block and its descendants.
``set_root_props``  ``{op, props}``
    Shallow-merge into ``root.props``. Only root props listed in the schema are
    accepted; ``null`` removes one (all root props are optional).

``zones`` are read-only: the validator rejects any change to them in writable
mode, so ids that live only in ``zones`` are reported as not editable and
operations never create or move blocks there.
"""

from __future__ import annotations

import copy
import uuid
from dataclasses import dataclass, field
from typing import Any

from .validator import ContentError, load_schema

MAX_OPERATIONS = 100

OPERATION_NAMES = (
    "update_props",
    "insert_block",
    "move_block",
    "remove_block",
    "set_root_props",
)


@dataclass(frozen=True)
class OperationError(ContentError):
    """A ContentError that also says which operation (0-based) it came from."""

    index: int = -1

    def to_dict(self) -> dict[str, Any]:
        return {"operation": self.index, "path": self.path, "message": self.message}


class PageOperationError(ValueError):
    """Raised with the problems of the first failing operation."""

    def __init__(self, errors: list[OperationError]):
        self.errors = errors
        shown = "; ".join(f"{e.path}: {e.message}" for e in errors[:5])
        more = f" (+{len(errors) - 5} more)" if len(errors) > 5 else ""
        super().__init__(f"Invalid page operations: {shown}{more}")

    def to_list(self) -> list[dict[str, Any]]:
        return [e.to_dict() for e in self.errors]


@dataclass
class ApplyResult:
    content: dict[str, Any]
    created_ids: list[str] = field(default_factory=list)


class _Fail(Exception):
    def __init__(self, path: str, message: str):
        self.path = path
        self.message = message


def apply_operations(content: dict[str, Any], operations: list[dict[str, Any]]) -> ApplyResult:
    """Apply ``operations`` to a deep copy of ``content``. See module docstring."""
    if not isinstance(operations, list):
        raise PageOperationError([OperationError("$.operations", "operations must be a list.", -1)])
    if len(operations) > MAX_OPERATIONS:
        raise PageOperationError(
            [
                OperationError(
                    "$.operations",
                    f"Too many operations ({len(operations)}); the maximum is {MAX_OPERATIONS} "
                    "per call. Split them across several calls.",
                    -1,
                )
            ]
        )
    if not isinstance(content, dict):
        raise PageOperationError([OperationError("$", "Page content must be an object.", -1)])

    engine = _Engine(copy.deepcopy(content))
    for index, op in enumerate(operations):
        base = f"$.operations[{index}]"
        try:
            engine.apply(op, base)
        except _Fail as exc:
            raise PageOperationError([OperationError(exc.path, exc.message, index)]) from None
    return ApplyResult(content=engine.doc, created_ids=engine.created)


# --------------------------------------------------------------------------


def _slot_names(spec: dict[str, Any]) -> list[str]:
    return [n for n, p in spec["props"].items() if p.get("type") == "slot"]


class _Engine:
    def __init__(self, doc: dict[str, Any]):
        self.doc = doc
        self.created: list[str] = []
        self.blocks: dict[str, Any] = load_schema()["blocks"]

    # -- tree helpers ------------------------------------------------------

    def _children(self, block: dict[str, Any]):
        """Yield (slot_name, list) for each slot list actually present on block."""
        spec = self.blocks.get(block.get("type"))
        props = block.get("props")
        if spec is None or not isinstance(props, dict):
            return
        for name in _slot_names(spec):
            lst = props.get(name)
            if isinstance(lst, list):
                yield name, lst

    def _find(self, block_id: str):
        """Locate a block in ``content``: (block, containing_list) or None."""
        stack = [self.doc.get("content")]
        while stack:
            lst = stack.pop()
            if not isinstance(lst, list):
                continue
            for item in lst:
                if not isinstance(item, dict):
                    continue
                props = item.get("props")
                if isinstance(props, dict) and props.get("id") == block_id:
                    return item, lst
                for _, child_list in self._children(item):
                    stack.append(child_list)
        return None

    def _in_zones(self, block_id: str) -> bool:
        zones = self.doc.get("zones")
        if not isinstance(zones, dict):
            return False
        stack = [z for z in zones.values()]
        while stack:
            lst = stack.pop()
            if not isinstance(lst, list):
                continue
            for item in lst:
                if not isinstance(item, dict):
                    continue
                props = item.get("props")
                if isinstance(props, dict) and props.get("id") == block_id:
                    return True
                stack.extend(child for _, child in self._children(item))
        return False

    def _require(self, block_id: Any, path: str):
        if not isinstance(block_id, str) or not block_id:
            raise _Fail(path, "Expected a block id string (the props.id of an existing block).")
        found = self._find(block_id)
        if found is None:
            if self._in_zones(block_id):
                raise _Fail(
                    path,
                    f"Block {block_id!r} lives in zones, which are read-only. "
                    "Only blocks under content can be edited.",
                )
            raise _Fail(
                path,
                f"Block id {block_id!r} not found. Use an id from the page content "
                "(props.id of an existing block).",
            )
        return found

    def _destination(self, op: dict[str, Any], base: str) -> list[Any]:
        """The target list named by parent_id/slot (index checked by the caller)."""
        parent_id = op.get("parent_id")
        slot = op.get("slot")
        if parent_id is None:
            if slot is not None:
                raise _Fail(
                    f"{base}.slot", "slot must be null when parent_id is null (top-level content)."
                )
            content = self.doc.setdefault("content", [])
            if not isinstance(content, list):
                raise _Fail("$.content", "Page content is malformed: content is not a list.")
            return content
        parent, _ = self._require(parent_id, f"{base}.parent_id")
        spec = self.blocks.get(parent.get("type"))
        slots = _slot_names(spec) if spec else []
        if not slots:
            raise _Fail(
                f"{base}.parent_id",
                f"{parent.get('type')} blocks have no slots and cannot contain children. "
                "Only Grid and Flex can; use their id as parent_id.",
            )
        if not isinstance(slot, str) or slot not in slots:
            raise _Fail(
                f"{base}.slot",
                f"slot must be one of {slots} for a {parent['type']} parent, got {slot!r}.",
            )
        props = parent["props"]
        if not isinstance(props.get(slot), list):
            props[slot] = []
        return props[slot]

    @staticmethod
    def _resolve_index(op: dict[str, Any], target: list[Any], base: str) -> int:
        index = op.get("index")
        if index is None:
            return len(target)
        if isinstance(index, bool) or not isinstance(index, int):
            raise _Fail(f"{base}.index", f"index must be an integer or null, got {index!r}.")
        if index < 0 or index > len(target):
            raise _Fail(
                f"{base}.index",
                f"index {index} is out of range; the target list has {len(target)} block(s) so "
                f"valid values are 0 to {len(target)} (or null to append).",
            )
        return index

    # -- dispatch ----------------------------------------------------------

    def apply(self, op: Any, base: str) -> None:
        if not isinstance(op, dict):
            raise _Fail(base, "Each operation must be an object with an 'op' field.")
        name = op.get("op")
        if name not in OPERATION_NAMES:
            raise _Fail(
                f"{base}.op",
                f"Unknown operation {name!r}. Use one of: {', '.join(OPERATION_NAMES)}.",
            )
        getattr(self, f"_op_{name}")(op, base)

    # -- operations --------------------------------------------------------

    def _op_update_props(self, op: dict[str, Any], base: str) -> None:
        block, _ = self._require(op.get("id"), f"{base}.id")
        props = op.get("props")
        if not isinstance(props, dict) or not props:
            raise _Fail(f"{base}.props", "props must be a non-empty object of props to change.")
        btype = block["type"]
        spec = self.blocks.get(btype)
        if spec is None:
            raise _Fail(f"{base}.id", f"Block {op['id']!r} has unknown type {btype!r}.")
        if not spec["writable"]:
            raise _Fail(
                f"{base}.id",
                f"{btype} blocks cannot be changed here; leave them as they are "
                "(you can still move or remove them).",
            )
        for key, value in props.items():
            kpath = f"{base}.props.{key}"
            if key in ("id", "type"):
                raise _Fail(kpath, f"{key} cannot be changed.")
            pspec = spec["props"].get(key)
            if pspec is None:
                raise _Fail(
                    kpath, f"Unknown prop for {btype}. Allowed: {', '.join(sorted(spec['props']))}."
                )
            if pspec.get("type") == "slot":
                raise _Fail(
                    kpath,
                    f"{key} holds child blocks and cannot be replaced with update_props. "
                    "Use insert_block, move_block or remove_block.",
                )
            if value is None and key in spec["required"]:
                raise _Fail(
                    kpath, f"{key} is required for {btype} and cannot be removed; set a value."
                )
        target = block["props"]
        for key, value in props.items():
            if value is None:
                target.pop(key, None)
            else:
                target[key] = copy.deepcopy(value)

    def _op_set_root_props(self, op: dict[str, Any], base: str) -> None:
        props = op.get("props")
        if not isinstance(props, dict) or not props:
            raise _Fail(f"{base}.props", "props must be a non-empty object of root props.")
        specs = load_schema()["root"]["props"]
        for key in props:
            if key not in specs:
                raise _Fail(
                    f"{base}.props.{key}",
                    f"Unknown root prop. Allowed: {', '.join(specs)}.",
                )
        root = self.doc.get("root")
        if not isinstance(root, dict):
            root = self.doc["root"] = {}
        root_props = root.get("props")
        if not isinstance(root_props, dict):
            root_props = root["props"] = {}
        for key, value in props.items():
            if value is None:
                root_props.pop(key, None)
            else:
                root_props[key] = copy.deepcopy(value)

    def _op_remove_block(self, op: dict[str, Any], base: str) -> None:
        block, lst = self._require(op.get("id"), f"{base}.id")
        for i, item in enumerate(lst):
            if item is block:
                del lst[i]
                return

    def _op_insert_block(self, op: dict[str, Any], base: str) -> None:
        raw = op.get("block")
        if not isinstance(raw, dict):
            raise _Fail(f"{base}.block", 'block must be an object like {"type": ..., "props": {}}.')
        new_block = self._build_block(raw, f"{base}.block", 1)
        target = self._destination(op, base)
        index = self._resolve_index(op, target, base)
        target.insert(index, new_block)

    def _op_move_block(self, op: dict[str, Any], base: str) -> None:
        block, source = self._require(op.get("id"), f"{base}.id")
        target = self._destination(op, base)
        # Moving into itself or a descendant: the target list lives inside the block.
        if self._contains_list(block, target):
            raise _Fail(
                f"{base}.parent_id",
                f"Cannot move block {op['id']!r} into itself or one of its own descendants.",
            )
        position = next(i for i, item in enumerate(source) if item is block)
        # Validate the index against the target as it will be once the block is out.
        remaining = len(target) - (1 if target is source else 0)
        index = op.get("index")
        if index is None:
            index = remaining
        elif isinstance(index, bool) or not isinstance(index, int):
            raise _Fail(f"{base}.index", f"index must be an integer or null, got {index!r}.")
        elif index < 0 or index > remaining:
            raise _Fail(
                f"{base}.index",
                f"index {index} is out of range; after taking the block out the target list "
                f"has {remaining} block(s) so valid values are 0 to {remaining} "
                "(or null to append).",
            )
        del source[position]
        target.insert(index, block)

    def _contains_list(self, block: dict[str, Any], target: list[Any]) -> bool:
        stack = [block]
        while stack:
            current = stack.pop()
            for _, lst in self._children(current):
                if lst is target:
                    return True
                stack.extend(c for c in lst if isinstance(c, dict))
        return False

    # -- building inserted blocks -----------------------------------------

    def _build_block(self, raw: dict[str, Any], path: str, depth: int) -> dict[str, Any]:
        extra = [k for k in raw if k not in ("type", "props")]
        if extra:
            raise _Fail(f"{path}.{extra[0]}", "Unknown key on a block; only type and props.")
        btype = raw.get("type")
        spec = self.blocks.get(btype) if isinstance(btype, str) else None
        if spec is None:
            writable = sorted(n for n, s in self.blocks.items() if s["writable"])
            raise _Fail(
                f"{path}.type",
                f"Unknown block type {btype!r}. Writable types: {', '.join(writable)}.",
            )
        if not spec["writable"]:
            writable = sorted(n for n, s in self.blocks.items() if s["writable"])
            raise _Fail(
                f"{path}.type",
                f"{btype} blocks cannot be created here. Writable types: {', '.join(writable)}.",
            )
        raw_props = raw.get("props", {})
        if raw_props is None:
            raw_props = {}
        if not isinstance(raw_props, dict):
            raise _Fail(f"{path}.props", "props must be an object.")

        new_id = f"{btype}-{uuid.uuid4()}"
        self.created.append(new_id)  # parent before its children
        slots = _slot_names(spec)
        props: dict[str, Any] = {}
        for key, value in raw_props.items():
            kpath = f"{path}.props.{key}"
            if key == "id":
                continue  # server-assigned
            pspec = spec["props"].get(key)
            if pspec is None:
                raise _Fail(
                    kpath, f"Unknown prop for {btype}. Allowed: {', '.join(sorted(spec['props']))}."
                )
            if key in slots:
                if not isinstance(value, list):
                    raise _Fail(kpath, "A slot must be a list of blocks.")
                children = []
                for i, child in enumerate(value):
                    if not isinstance(child, dict):
                        raise _Fail(f"{kpath}[{i}]", "A block must be an object.")
                    children.append(self._build_block(child, f"{kpath}[{i}]", depth + 1))
                props[key] = children
            elif value is not None:
                props[key] = copy.deepcopy(value)

        for key, pspec in spec["props"].items():
            if key in props or pspec.get("legacy"):
                continue
            if pspec.get("type") == "slot":
                if key in spec["required"]:
                    props[key] = []
            elif "default" in pspec:
                props[key] = copy.deepcopy(pspec["default"])

        return {"type": btype, "props": {"id": new_id, **props}}
