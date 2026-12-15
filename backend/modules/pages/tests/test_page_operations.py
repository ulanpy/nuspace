import copy
import re
import uuid

import pytest
from backend.modules.pages.blocks.operations import (
    MAX_OPERATIONS,
    ApplyResult,
    PageOperationError,
    apply_operations,
)
from backend.modules.pages.blocks.validator import load_schema, validate_page_content

BLOCKS = load_schema()["blocks"]
WRITABLE = sorted(n for n, s in BLOCKS.items() if s["writable"])
UUID_TAIL = r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"


def bid(block_type: str) -> str:
    return f"{block_type}-{uuid.uuid4()}"


def block(block_type: str, **props):
    return {"type": block_type, "props": {"id": bid(block_type), **props}}


def doc(*blocks, root=None):
    return {"root": {"props": root or {}}, "content": list(blocks), "zones": {}}


def ids(blocks):
    return [b["props"]["id"] for b in blocks]


def fails(content, operations):
    with pytest.raises(PageOperationError) as exc:
        apply_operations(content, operations)
    return exc.value


def msg(err: PageOperationError) -> str:
    return " ".join(e.message for e in err.errors)


def is_fresh_id(value: str, block_type: str) -> bool:
    return re.fullmatch(f"{block_type}-{UUID_TAIL}", value) is not None


def test_returns_apply_result_and_does_not_mutate_input():
    a = block("Heading", text="A")
    page = doc(a)
    snapshot = copy.deepcopy(page)
    result = apply_operations(
        page,
        [
            {"op": "update_props", "id": a["props"]["id"], "props": {"text": "B"}},
            {"op": "insert_block", "block": {"type": "Divider"}},
            {"op": "set_root_props", "props": {"fontFamily": "Lora"}},
        ],
    )
    assert isinstance(result, ApplyResult)
    assert page == snapshot
    assert result.content is not page
    assert result.content["content"][0]["props"]["text"] == "B"


def test_update_props_merges_and_keeps_other_props_and_id():
    a = block("Heading", text="A", level="h2", align="left")
    page = doc(a)
    out = apply_operations(
        page, [{"op": "update_props", "id": a["props"]["id"], "props": {"text": "New"}}]
    ).content
    props = out["content"][0]["props"]
    assert props == {**a["props"], "text": "New"}


def test_update_props_null_removes_optional_prop_only():
    a = block("Heading", text="A", textColor="#ff0000")
    page = doc(a)
    out = apply_operations(
        page, [{"op": "update_props", "id": a["props"]["id"], "props": {"textColor": None}}]
    ).content
    assert "textColor" not in out["content"][0]["props"]
    err = fails(page, [{"op": "update_props", "id": a["props"]["id"], "props": {"align": None}}])
    assert "required" in msg(err)
    assert err.errors[0].index == 0


def test_update_props_rejects_id_type_unknown_and_slot():
    grid = block("Grid", items=[])
    page = doc(grid)
    gid = grid["props"]["id"]
    assert "cannot be changed" in msg(
        fails(page, [{"op": "update_props", "id": gid, "props": {"id": "x"}}])
    )
    assert "cannot be changed" in msg(
        fails(page, [{"op": "update_props", "id": gid, "props": {"type": "Flex"}}])
    )
    assert "Allowed" in msg(fails(page, [{"op": "update_props", "id": gid, "props": {"nope": 1}}]))
    err = fails(page, [{"op": "update_props", "id": gid, "props": {"items": []}}])
    assert "insert_block" in msg(err)


def test_update_props_on_non_writable_block_is_rejected():
    video = block("Video", url="https://example.com/v")
    err = fails(
        doc(video), [{"op": "update_props", "id": video["props"]["id"], "props": {"url": "x"}}]
    )
    assert "cannot be changed" in msg(err)


def test_insert_top_level_append_index_and_defaults():
    a, b = block("Heading", text="A"), block("Heading", text="B")
    page = doc(a, b)
    result = apply_operations(
        page,
        [
            {"op": "insert_block", "block": {"type": "Text", "props": {"text": "mid"}}, "index": 1},
            {"op": "insert_block", "block": {"type": "Divider"}},
            {"op": "insert_block", "block": {"type": "Space"}, "index": 0},
        ],
    )
    out = result.content["content"]
    assert [x["type"] for x in out] == ["Space", "Heading", "Text", "Heading", "Divider"]
    assert out[2]["props"]["text"] == "mid"
    # defaults filled
    assert out[0]["props"]["size"] == BLOCKS["Space"]["props"]["size"]["default"]
    assert out[2]["props"]["align"] == BLOCKS["Text"]["props"]["align"]["default"]
    assert result.created_ids == [
        out[2]["props"]["id"],
        out[4]["props"]["id"],
        out[0]["props"]["id"],
    ]


def test_insert_ignores_client_ids_and_assigns_fresh_typed_uuid4():
    client_id = "Heading-00000000-0000-0000-0000-000000000000"
    result = apply_operations(
        doc(),
        [{"op": "insert_block", "block": {"type": "Heading", "props": {"id": client_id}}}],
    )
    new_id = result.content["content"][0]["props"]["id"]
    assert new_id != client_id
    assert is_fresh_id(new_id, "Heading")
    assert result.created_ids == [new_id]


def test_nested_insert_grid_with_children_gets_fresh_ids_everywhere():
    result = apply_operations(
        doc(),
        [
            {
                "op": "insert_block",
                "block": {
                    "type": "Grid",
                    "props": {
                        "numColumns": 2,
                        "items": [
                            {"type": "Text", "props": {"id": "mine", "text": "one"}},
                            {"type": "Text", "props": {"text": "two"}},
                        ],
                    },
                },
            }
        ],
    )
    grid = result.content["content"][0]
    kids = grid["props"]["items"]
    assert is_fresh_id(grid["props"]["id"], "Grid")
    assert [k["props"]["text"] for k in kids] == ["one", "two"]
    assert all(is_fresh_id(k["props"]["id"], "Text") for k in kids)
    assert len({grid["props"]["id"], *ids(kids)}) == 3
    assert result.created_ids == [grid["props"]["id"], *ids(kids)]
    assert "gap" in grid["props"]  # defaults filled on the container too


def test_insert_into_slot_with_index_and_empty_slot_default():
    grid = block("Grid", numColumns=2, gap=16, items=[])
    page = doc(grid)
    gid = grid["props"]["id"]
    result = apply_operations(
        page,
        [
            {"op": "insert_block", "block": {"type": "Text"}, "parent_id": gid, "slot": "items"},
            {
                "op": "insert_block",
                "block": {"type": "Heading"},
                "parent_id": gid,
                "slot": "items",
                "index": 0,
            },
        ],
    )
    items = result.content["content"][0]["props"]["items"]
    assert [i["type"] for i in items] == ["Heading", "Text"]


def test_insert_unknown_type_non_writable_and_extra_keys():
    assert "Unknown block type" in msg(
        fails(doc(), [{"op": "insert_block", "block": {"type": "Nope"}}])
    )
    err = fails(doc(), [{"op": "insert_block", "block": {"type": "Video"}}])
    assert "cannot be created" in msg(err)
    assert "Writable types" in msg(err)
    assert "Unknown key" in msg(
        fails(doc(), [{"op": "insert_block", "block": {"type": "Text", "id": "x"}}])
    )
    assert "Unknown prop" in msg(
        fails(doc(), [{"op": "insert_block", "block": {"type": "Text", "props": {"zzz": 1}}}])
    )


def test_bad_slot_lists_valid_slots():
    grid = block("Grid", items=[])
    gid = grid["props"]["id"]
    page = doc(grid, block("Heading", text="x"))
    err = fails(
        page,
        [{"op": "insert_block", "block": {"type": "Text"}, "parent_id": gid, "slot": "children"}],
    )
    assert "['items']" in msg(err)
    assert err.errors[0].path == "$.operations[0].slot"
    # slot required when parent given
    assert "slot" in msg(
        fails(page, [{"op": "insert_block", "block": {"type": "Text"}, "parent_id": gid}])
    )
    # slot without parent
    assert "null" in msg(
        fails(page, [{"op": "insert_block", "block": {"type": "Text"}, "slot": "items"}])
    )
    # parent without slots
    heading_id = page["content"][1]["props"]["id"]
    assert "no slots" in msg(
        fails(
            page,
            [
                {
                    "op": "insert_block",
                    "block": {"type": "Text"},
                    "parent_id": heading_id,
                    "slot": "items",
                }
            ],
        )
    )


@pytest.mark.parametrize("index", [-1, 3, 99, "1", 1.5, True])
def test_bad_index_states_valid_range(index):
    page = doc(block("Heading"), block("Heading"))
    err = fails(page, [{"op": "insert_block", "block": {"type": "Text"}, "index": index}])
    assert err.errors[0].path == "$.operations[0].index"
    if isinstance(index, int) and not isinstance(index, bool):
        assert "0 to 2" in msg(err)


def test_unknown_id_and_unknown_op():
    page = doc(block("Heading"))
    err = fails(page, [{"op": "remove_block", "id": "Heading-missing"}])
    assert "not found" in msg(err)
    assert err.errors[0].path == "$.operations[0].id"
    err = fails(page, [{"op": "explode"}])
    assert "Unknown operation" in msg(err)
    assert "update_props" in msg(err)
    assert "object" in msg(fails(page, ["remove_block"]))
    assert "not found" in msg(
        fails(
            page,
            [
                {
                    "op": "insert_block",
                    "block": {"type": "Text"},
                    "parent_id": "Grid-nope",
                    "slot": "items",
                }
            ],
        )
    )


def test_zone_blocks_are_read_only():
    z = block("Heading")
    page = doc()
    page["zones"] = {"main:zone": [z]}
    err = fails(page, [{"op": "remove_block", "id": z["props"]["id"]}])
    assert "zones" in msg(err)


def test_remove_top_level_nested_and_descendants():
    t1, t2 = block("Text", text="1"), block("Text", text="2")
    inner = block("Flex", items=[block("Text", text="deep")])
    grid = block("Grid", items=[t1, t2, inner])
    keep = block("Heading", text="keep")
    page = doc(keep, grid)
    out = apply_operations(
        page,
        [
            {"op": "remove_block", "id": t1["props"]["id"]},
            {"op": "remove_block", "id": inner["props"]["id"]},
        ],
    ).content
    assert ids(out["content"][1]["props"]["items"]) == [t2["props"]["id"]]
    out = apply_operations(page, [{"op": "remove_block", "id": grid["props"]["id"]}]).content
    assert ids(out["content"]) == [keep["props"]["id"]]
    # the removed descendants are gone for later operations too
    err = fails(
        page,
        [
            {"op": "remove_block", "id": grid["props"]["id"]},
            {"op": "remove_block", "id": t2["props"]["id"]},
        ],
    )
    assert err.errors[0].index == 1


def test_move_between_levels_and_ordering():
    a, b, c = block("Heading", text="a"), block("Heading", text="b"), block("Heading", text="c")
    grid = block("Grid", items=[])
    gid = grid["props"]["id"]
    page = doc(a, b, c, grid)
    out = apply_operations(
        page,
        [
            {"op": "move_block", "id": a["props"]["id"], "parent_id": gid, "slot": "items"},
            {
                "op": "move_block",
                "id": c["props"]["id"],
                "parent_id": gid,
                "slot": "items",
                "index": 0,
            },
        ],
    ).content
    assert ids(out["content"]) == [b["props"]["id"], gid]
    assert ids(out["content"][1]["props"]["items"]) == [c["props"]["id"], a["props"]["id"]]
    # and back out to the top, at index 0
    out2 = apply_operations(
        out,
        [{"op": "move_block", "id": a["props"]["id"], "parent_id": None, "slot": None, "index": 0}],
    ).content
    assert ids(out2["content"]) == [a["props"]["id"], b["props"]["id"], gid]
    # moved block is the same object content, untouched
    assert out2["content"][0] == a


def test_move_within_same_list_uses_index_after_removal():
    a, b, c = block("Text"), block("Text"), block("Text")
    page = doc(a, b, c)
    out = apply_operations(page, [{"op": "move_block", "id": a["props"]["id"], "index": 2}]).content
    assert ids(out["content"]) == [b["props"]["id"], c["props"]["id"], a["props"]["id"]]
    err = fails(page, [{"op": "move_block", "id": a["props"]["id"], "index": 3}])
    assert "0 to 2" in msg(err)


def test_move_into_self_or_descendant_rejected():
    leaf = block("Text")
    inner = block("Grid", items=[leaf])
    outer = block("Flex", items=[inner])
    page = doc(outer)
    oid, iid = outer["props"]["id"], inner["props"]["id"]
    for target in (oid, iid):
        err = fails(page, [{"op": "move_block", "id": oid, "parent_id": target, "slot": "items"}])
        assert "descendants" in msg(err)
    err = fails(page, [{"op": "move_block", "id": iid, "parent_id": iid, "slot": "items"}])
    assert "descendants" in msg(err)
    # moving a nested block up is fine
    out = apply_operations(page, [{"op": "move_block", "id": iid}]).content
    assert ids(out["content"]) == [oid, iid]


def test_set_root_props_merges_removes_and_rejects_unknown():
    page = doc(root={"backgroundColor": "#fff", "fontFamily": "Inter"})
    out = apply_operations(
        page,
        [{"op": "set_root_props", "props": {"fontFamily": "Lora", "backgroundColor": None}}],
    ).content
    assert out["root"]["props"] == {"fontFamily": "Lora"}
    err = fails(page, [{"op": "set_root_props", "props": {"bogus": 1}}])
    assert "Allowed" in msg(err)
    # works on a page without root
    out = apply_operations({}, [{"op": "set_root_props", "props": {"fontFamily": "Lora"}}]).content
    assert out["root"]["props"] == {"fontFamily": "Lora"}


def test_insert_into_empty_document_creates_content():
    out = apply_operations({}, [{"op": "insert_block", "block": {"type": "Heading"}}]).content
    assert len(out["content"]) == 1


def test_untouched_blocks_keep_ids_and_content():
    keep1 = block("Heading", text="keep")
    keep2 = block("Grid", items=[block("Text", text="inner")])
    page = doc(keep1, keep2)
    out = apply_operations(
        page, [{"op": "insert_block", "block": {"type": "Divider"}, "index": 1}]
    ).content
    assert out["content"][0] == keep1
    assert out["content"][2] == keep2


def test_more_than_max_operations_rejected():
    ops = [{"op": "insert_block", "block": {"type": "Divider"}}] * (MAX_OPERATIONS + 1)
    err = fails(doc(), ops)
    assert str(MAX_OPERATIONS) in msg(err)
    assert len(apply_operations(doc(), ops[:MAX_OPERATIONS]).content["content"]) == MAX_OPERATIONS


def test_all_or_nothing_third_op_fails():
    a = block("Heading", text="a")
    page = doc(a)
    snapshot = copy.deepcopy(page)
    err = fails(
        page,
        [
            {"op": "update_props", "id": a["props"]["id"], "props": {"text": "changed"}},
            {"op": "insert_block", "block": {"type": "Text"}},
            {"op": "remove_block", "id": "Heading-does-not-exist"},
        ],
    )
    assert err.errors[0].index == 2
    assert err.to_list()[0]["operation"] == 2
    assert page == snapshot


@pytest.mark.parametrize("block_type", WRITABLE)
def test_every_writable_type_inserted_with_defaults_passes_validation(block_type):
    page = doc()
    result = apply_operations(page, [{"op": "insert_block", "block": {"type": block_type}}])
    validate_page_content(result.content, mode="writable", previous=page)


def test_typical_edit_passes_writable_validation_and_preserves_video():
    video = block("Video", url="https://example.com/watch")
    existing = block("Heading", text="Old")
    page = doc(video, existing)
    video_before = copy.deepcopy(video)
    result = apply_operations(
        page,
        [
            {
                "op": "insert_block",
                "block": {"type": "Heading", "props": {"text": "Welcome", "level": "1"}},
                "index": 1,
            },
            {
                "op": "insert_block",
                "block": {
                    "type": "Grid",
                    "props": {
                        "numColumns": 2,
                        "items": [
                            {"type": "Text", "props": {"text": "Left"}},
                            {"type": "Text", "props": {"text": "Right"}},
                        ],
                    },
                },
            },
            {"op": "update_props", "id": existing["props"]["id"], "props": {"text": "New"}},
            {"op": "set_root_props", "props": {"fontFamily": "Lora"}},
        ],
    )
    cleaned = validate_page_content(result.content, mode="writable", previous=page)
    assert cleaned["content"][0] == video_before
    assert [b["type"] for b in cleaned["content"]] == ["Video", "Heading", "Heading", "Grid"]
    assert len(result.created_ids) == 4
