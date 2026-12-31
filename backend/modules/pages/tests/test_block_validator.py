import copy
import json
import re
import uuid

import pytest
from backend.modules.pages.blocks.validator import (
    PageContentValidationError,
    collect_image_filenames,
    is_dangerous_href,
    load_schema,
    sanitize_html,
    validate_page_content,
)

SCHEMA = load_schema()
BLOCKS = SCHEMA["blocks"]
WRITABLE = sorted(n for n, s in BLOCKS.items() if s["writable"])
NON_WRITABLE = sorted(n for n, s in BLOCKS.items() if not s["writable"])


def bid(block_type: str) -> str:
    return f"{block_type}-{uuid.uuid4()}"


def block(block_type: str, **props):
    return {"type": block_type, "props": {"id": bid(block_type), **props}}


def doc(*blocks, root=None):
    return {"root": {"props": root or {}}, "content": list(blocks), "zones": {}}


def with_ids(node):
    """Give an example block (and its nested slot blocks) fresh ids."""
    node = copy.deepcopy(node)
    props = {"id": bid(node["type"]), **node["props"]}
    for name, spec in BLOCKS[node["type"]]["props"].items():
        if spec["type"] == "slot" and name in props:
            props[name] = [with_ids(child) for child in props[name]]
    return {"type": node["type"], "props": props}


def default_block(block_type: str):
    props = {
        name: copy.deepcopy(spec["default"])
        for name, spec in BLOCKS[block_type]["props"].items()
        if "default" in spec
    }
    return block(block_type, **props)


def errors_of(content, **kwargs):
    with pytest.raises(PageContentValidationError) as exc:
        validate_page_content(content, **kwargs)
    return exc.value.errors


def paths(errors):
    return [e.path for e in errors]


# -- valid documents --------------------------------------------------------


@pytest.mark.parametrize("name", sorted(BLOCKS))
def test_default_props_valid_in_editor_mode_and_roundtrip(name):
    content = doc(default_block(name))
    assert validate_page_content(content, mode="editor") == content


@pytest.mark.parametrize("name", sorted(BLOCKS))
def test_schema_example_valid_in_editor_mode(name):
    content = doc(with_ids(BLOCKS[name]["example"]))
    validate_page_content(content, mode="editor")


@pytest.mark.parametrize("name", WRITABLE)
def test_schema_example_valid_in_writable_mode(name):
    content = doc(with_ids(BLOCKS[name]["example"]))
    cleaned = validate_page_content(content, mode="writable")
    # Props present in the example are untouched; only missing required props are added.
    example_props = content["content"][0]["props"]
    cleaned_props = cleaned["content"][0]["props"]
    slots = {n for n, s in BLOCKS[name]["props"].items() if s["type"] == "slot"}
    for key, value in example_props.items():
        if key in slots:
            assert [c["props"]["id"] for c in cleaned_props[key]] == [
                c["props"]["id"] for c in value
            ]
        else:
            assert cleaned_props[key] == value


@pytest.mark.parametrize("name", WRITABLE)
def test_default_props_valid_in_writable_mode_and_roundtrip(name):
    content = doc(default_block(name))
    assert validate_page_content(content, mode="writable") == content


def test_writable_fills_missing_required_props_from_defaults():
    cleaned = validate_page_content(doc(block("Grid")), mode="writable")
    props = cleaned["content"][0]["props"]
    assert props["numColumns"] == 4 and props["gap"] == 24 and props["items"] == []


def test_nested_slots_in_both_modes():
    inner = block(
        "Flex",
        direction="row",
        justifyContent="start",
        gap=8,
        wrap="wrap",
        items=[block("Heading", text="Hi", align="left")],
    )
    outer = block(
        "Grid", numColumns=2, gap=16, items=[inner, block("Text", text="x", align="left")]
    )
    content = doc(outer)
    assert validate_page_content(content, mode="editor") == content
    assert validate_page_content(content, mode="writable") == content


def test_ids_are_untouched_and_input_not_mutated():
    content = doc(block("RichText", richtext="<p>a</p><script>x</script>"))
    snapshot = copy.deepcopy(content)
    cleaned = validate_page_content(content, mode="editor")
    assert content == snapshot
    assert cleaned["content"][0]["props"]["id"] == content["content"][0]["props"]["id"]
    assert cleaned["content"][0]["props"]["richtext"] == "<p>a</p>"


def test_editor_accepts_unknown_props_legacy_values_and_extra_keys():
    content = doc(
        block("Callout", tone="neutral", futureProp={"a": 1}),
        {**block("Space", size="24px"), "readOnly": {"x": True}},
        block("Card", buttonLabel="Go", buttonHref="https://example.com"),
    )
    content["extra"] = 1
    assert validate_page_content(content, mode="editor") == content


def test_editor_accepts_minimal_documents():
    assert validate_page_content({"content": []}, mode="editor") == {"content": []}
    assert validate_page_content({"root": {}, "content": []}, mode="editor")


def test_editor_validates_legacy_zones():
    content = doc()
    content["zones"] = {"Grid-1:items": [block("Text", text="x", align="left")]}
    assert validate_page_content(content, mode="editor") == content
    content["zones"] = {"Grid-1:items": [{"type": "Nope", "props": {"id": "x"}}]}
    assert "$.zones['Grid-1:items'][0].type" in paths(errors_of(content, mode="editor"))


# -- rejected shapes --------------------------------------------------------


@pytest.mark.parametrize("mode", ["editor", "writable"])
def test_unknown_block_type_rejected_with_path(mode):
    content = doc(
        block("Heading", text="x", align="left"), {"type": "Blink", "props": {"id": "Blink-1"}}
    )
    errors = errors_of(content, mode=mode)
    assert paths(errors) == ["$.content[1].type"]
    assert "Known types" in errors[0].message


@pytest.mark.parametrize(
    "content,path",
    [
        ([], "$"),
        ("x", "$"),
        ({"content": "nope"}, "$.content"),
        ({"content": [], "root": []}, "$.root"),
        ({"content": [], "root": {"props": []}}, "$.root.props"),
        ({"content": [], "zones": []}, "$.zones"),
        ({"content": ["x"]}, "$.content[0]"),
        ({"content": [{"props": {"id": "a"}}]}, "$.content[0].type"),
        ({"content": [{"type": "Text"}]}, "$.content[0].props"),
        ({"content": [{"type": "Text", "props": []}]}, "$.content[0].props"),
        ({"content": [{"type": "Text", "props": {}}]}, "$.content[0].props.id"),
        ({"content": [{"type": "Text", "props": {"id": 5}}]}, "$.content[0].props.id"),
    ],
)
@pytest.mark.parametrize("mode", ["editor", "writable"])
def test_malformed_shapes(content, path, mode):
    assert path in paths(errors_of(content, mode=mode))


def test_slot_must_be_list_of_blocks():
    errors = errors_of(doc(block("Grid", items="x")), mode="editor")
    assert paths(errors) == ["$.content[0].props.items"]
    errors = errors_of(
        doc(block("Grid", items=[{"type": "Zzz", "props": {"id": "a"}}])), mode="editor"
    )
    assert paths(errors) == ["$.content[0].props.items[0].type"]


def test_depth_limit():
    node = block("Text", text="x", align="left")
    for _ in range(SCHEMA["document"]["limits"]["maxDepth"] + 1):
        node = block(
            "Flex", direction="row", justifyContent="start", gap=0, wrap="wrap", items=[node]
        )
    assert any("nested deeper" in e.message for e in errors_of(doc(node), mode="editor"))


def test_block_count_and_size_limits():
    many = [block("Divider") for _ in range(SCHEMA["document"]["limits"]["maxBlocks"] + 1)]
    assert any("more than" in e.message for e in errors_of(doc(*many), mode="editor"))
    big = doc(
        block("Text", text="x" * (SCHEMA["document"]["limits"]["maxBytes"] + 1), align="left")
    )
    assert any("bytes" in e.message for e in errors_of(big, mode="editor"))


def test_errors_are_collected_not_first_only():
    content = doc({"type": "A", "props": {"id": "a"}}, {"type": "B", "props": {"id": "b"}})
    assert len(errors_of(content, mode="editor")) == 2


# -- HTML and hrefs -----------------------------------------------------------


def test_sanitize_html_removes_dangerous_markup():
    dirty = (
        '<p onclick="x()">hi <a href="javascript:alert(1)">bad</a> '
        '<a href="https://ok.example" target="_blank" onmouseover="x">ok</a></p>'
        '<script>alert(1)</script><iframe src="https://evil"></iframe>'
        "<img src=x onerror=alert(1)><style>p{}</style><!-- c -->"
    )
    clean = sanitize_html(dirty)
    for bad in (
        "javascript:",
        "onclick",
        "onmouseover",
        "<script",
        "<iframe",
        "<img",
        "<style",
        "alert",
        "<!--",
    ):
        assert bad not in clean
    assert 'href="https://ok.example"' in clean
    assert 'target="_blank"' in clean


def test_sanitize_html_keeps_editor_output():
    html = (
        '<h2>T</h2><p style="text-align: center">a <strong>b</strong> <em>c</em> <u>d</u> <s>e</s> '
        "<code>f</code><br>"
        '<a href="https://x.example" target="_blank" rel="noopener noreferrer nofollow">l</a></p>'
        '<ul><li>x</li></ul><ol start="3"><li>y</li></ol><blockquote><p>q</p></blockquote>'
        '<pre><code class="language-python">print()</code></pre><hr>'
        '<span data-type="inline-math" data-latex="x^2"></span>'
        '<div data-type="block-math" data-latex="y"></div>'
    )
    assert sanitize_html(html) == html


@pytest.mark.parametrize(
    "href",
    [
        "https://x.example",
        "http://x.example",
        "mailto:a@x.example",
        "tel:+77001234567",
        "ftp://x.example/f",
        "ftps://x.example/f",
        "callto:someone",
        "sms:+77001234567",
        "cid:part1",
        "xmpp:a@x.example",
        "/relative/path",
        "#section",
        "page.html",
    ],
)
def test_sanitize_html_keeps_every_link_the_editor_allows(href):
    html = f'<p><a href="{href}" target="_blank" rel="noopener noreferrer nofollow">l</a></p>'
    assert sanitize_html(html) == html


def test_sanitize_html_keeps_long_latex_and_odd_code_languages():
    latex = "x" * 5000
    html = (
        f'<span data-type="inline-math" data-latex="{latex}"></span>'
        '<pre><code class="language-c#">x</code></pre>'
        '<pre><code class="language-c++">x</code></pre>'
    )
    assert sanitize_html(html) == html


def test_sanitize_html_filters_style_class_and_data_type():
    clean = sanitize_html(
        '<p style="position:fixed;top:0">a</p><p style="text-align:right;color:red">b</p>'
        '<code class="evil language-x">c</code><span data-type="x" data-latex="1">d</span>'
    )
    assert "position" not in clean and "color" not in clean and "evil" not in clean
    assert 'data-type="x"' not in clean
    assert clean.count("text-align") == 0  # a style with extra declarations is dropped whole


def test_sanitize_html_is_idempotent():
    html = '<p>a &amp; b &lt; c</p><a href="https://x.example/?a=1&amp;b=2">l</a>'
    once = sanitize_html(html)
    assert sanitize_html(once) == once


@pytest.mark.parametrize("mode", ["editor", "writable"])
def test_richtext_and_hero_html_sanitized_in_both_modes(mode):
    rich = block("RichText", richtext="<p>a</p><script>x</script>")
    hero = block(
        "Hero",
        title="T",
        description="<p>d</p><img src=x onerror=y>",
        buttons=[{"label": "L", "href": "#"}],
        align="left",
        verticalGap="24px",
        horizontalGap="24px",
    )
    cleaned = validate_page_content(doc(rich, hero), mode=mode)
    assert cleaned["content"][0]["props"]["richtext"] == "<p>a</p>"
    assert cleaned["content"][1]["props"]["description"] == "<p>d</p>"


@pytest.mark.parametrize(
    "href",
    [
        "javascript:alert(1)",
        " JaVaScRiPt:alert(1)",
        "java%73cript:alert(1)",
        "vbscript:x",
        "data:text/html,x",
        "java\tscript:alert(1)",
        "\x01javascript:x",
    ],
)
def test_dangerous_hrefs_detected(href):
    assert is_dangerous_href(href)


@pytest.mark.parametrize(
    "href",
    [
        "https://example.com",
        "//example.com/x",
        "mailto:a@b.co",
        "tel:+7123",
        "#",
        "",
        "/p/slug",
        "page?x=javascript:1",
    ],
)
def test_safe_hrefs_pass(href):
    assert not is_dangerous_href(href)


UNSAFE_HREF_CASES = pytest.mark.parametrize(
    "content,path",
    [
        (
            doc(
                block(
                    "Button",
                    label="x",
                    href="javascript:alert(1)",
                    variant="primary",
                    size="large",
                    iconPosition="left",
                    iconOnly=False,
                )
            ),
            "$.content[0].props.href",
        ),
        (
            doc(block("Card", buttons=[{"label": "x", "href": "data:text/html,x"}])),
            "$.content[0].props.buttons[0].href",
        ),
        (
            doc(
                block(
                    "LinkTree",
                    buttons=[
                        {"label": "a", "href": "https://ok"},
                        {"label": "b", "href": "vbscript:x"},
                    ],
                    verticalGap="16px",
                )
            ),
            "$.content[0].props.buttons[1].href",
        ),
        (
            doc(
                block(
                    "Hero",
                    title="t",
                    buttons=[{"label": "a", "href": "javascript:1"}],
                    align="left",
                    verticalGap="8px",
                    horizontalGap="8px",
                )
            ),
            "$.content[0].props.buttons[0].href",
        ),
        (
            doc(
                block(
                    "Grid",
                    numColumns=1,
                    gap=0,
                    items=[
                        block(
                            "Button",
                            label="x",
                            href="javascript:1",
                            variant="primary",
                            size="large",
                            iconPosition="left",
                            iconOnly=False,
                        )
                    ],
                )
            ),
            "$.content[0].props.items[0].props.href",
        ),
    ],
)


def _value_at(document, path):
    """Resolve a `$.content[0].props.buttons[1].href` style path."""
    node = document
    for part in re.findall(r"[^.\[\]$]+", path):
        node = node[int(part)] if part.isdigit() else node[part]
    return node


@UNSAFE_HREF_CASES
def test_unsafe_hrefs_rejected_in_props_in_writable_mode(content, path):
    assert path in paths(errors_of(content, mode="writable"))


@UNSAFE_HREF_CASES
def test_unsafe_hrefs_are_neutralized_in_props_in_editor_mode(content, path):
    cleaned = validate_page_content(content, mode="editor")

    assert _value_at(cleaned, path) == ""
    assert _value_at(content, path) != ""  # the input is not mutated


def test_editor_keeps_safe_hrefs_next_to_neutralized_ones():
    content = doc(
        block(
            "LinkTree",
            buttons=[
                {"label": "a", "href": "https://ok"},
                {"label": "b", "href": "javascript:alert(1)"},
            ],
            verticalGap="16px",
        )
    )

    cleaned = validate_page_content(content, mode="editor")

    hrefs = [b["href"] for b in cleaned["content"][0]["props"]["buttons"]]
    assert hrefs == ["https://ok", ""]


def test_writable_still_rejects_an_unsafe_href_in_an_unchanged_block():
    existing = doc(block("Button", label="x", href="javascript:1"))

    errors = errors_of(copy.deepcopy(existing), mode="writable", previous=existing)

    assert paths(errors) == ["$.content[0].props.href"]


def test_editor_allows_empty_href():
    content = doc(block("Button", label="x", href=""))
    assert validate_page_content(content, mode="editor") == content


# -- writable mode ------------------------------------------------------------


@pytest.mark.parametrize("name", NON_WRITABLE)
def test_writable_rejects_non_writable_blocks(name):
    errors = errors_of(doc(default_block(name)), mode="writable")
    assert paths(errors) == ["$.content[0].type"]
    assert "cannot be created or changed" in errors[0].message


def test_writable_rejects_non_writable_block_nested_in_slot():
    content = doc(
        block(
            "Flex",
            direction="row",
            justifyContent="start",
            gap=0,
            wrap="wrap",
            items=[default_block("Video")],
        )
    )
    assert paths(errors_of(content, mode="writable")) == ["$.content[0].props.items[0].type"]


def test_writable_preserves_unchanged_non_writable_blocks():
    video = default_block("Video")
    previous = doc(video, block("Heading", text="old", align="left"))
    new = doc(block("Heading", text="new", align="left"), video)
    assert validate_page_content(new, mode="writable", previous=previous) == new
    changed = copy.deepcopy(new)
    changed["content"][1]["props"]["url"] = "https://youtu.be/xyz"
    assert paths(errors_of(changed, mode="writable", previous=previous)) == ["$.content[1].type"]


def test_writable_preserved_block_may_live_inside_a_slot():
    video = default_block("Video")
    previous = doc(block("Grid", numColumns=2, gap=8, items=[video]))
    assert validate_page_content(previous, mode="writable", previous=previous) == previous


@pytest.mark.parametrize(
    "props,path",
    [
        ({"text": "x", "level": "9", "align": "left"}, "$.content[0].props.level"),
        ({"text": "x", "level": 2, "align": "left"}, "$.content[0].props.level"),
        ({"text": 5, "align": "left"}, "$.content[0].props.text"),
        ({"text": "x", "align": "left", "size": 21}, "$.content[0].props.size"),
        ({"text": "x", "align": "left", "size": True}, "$.content[0].props.size"),
        ({"text": "x", "align": "left", "bogus": 1}, "$.content[0].props.bogus"),
        ({"text": "x" * 5000, "align": "left"}, "$.content[0].props.text"),
        (
            {"text": "x", "align": "left", "textColor": "red; background:url(x)"},
            "$.content[0].props.textColor",
        ),
        (
            {"text": "x", "align": "left", "layout": {"spanCol": 99}},
            "$.content[0].props.layout.spanCol",
        ),
        ({"text": "x", "align": "left", "layout": {"nope": 1}}, "$.content[0].props.layout.nope"),
        (
            {"text": "x", "align": "left", "layout": {"grow": "yes"}},
            "$.content[0].props.layout.grow",
        ),
    ],
)
def test_writable_typed_checks(props, path):
    assert path in paths(errors_of(doc(block("Heading", **props)), mode="writable"))


def test_writable_other_checks():
    assert "$.content[0].props.numColumns" in paths(
        errors_of(doc(block("Grid", numColumns=0, gap=1, items=[])), mode="writable")
    )
    assert "$.content[0].props.numColumns" in paths(
        errors_of(doc(block("Grid", numColumns=2.5, gap=1, items=[])), mode="writable")
    )
    assert "$.content[0].props.buttons" in paths(
        errors_of(
            doc(block("Card", buttons=[{"label": str(i)} for i in range(3)])), mode="writable"
        )
    )
    assert "$.content[0].props.tone" in paths(
        errors_of(doc(block("Callout", tone="neutral")), mode="writable")
    )
    assert "$.content[0].props.image" in paths(
        errors_of(doc(block("Image", image="https://evil.example/x.png")), mode="writable")
    )
    assert "$.content[0].props.image" in paths(
        errors_of(doc(block("Image", image="../x.png")), mode="writable")
    )


def test_writable_rejects_bad_ids_duplicates_and_extra_keys():
    good = block("Text", text="x", align="left")
    bad_type = {"type": "Text", "props": {"id": bid("Heading"), "text": "x", "align": "left"}}
    assert "$.content[0].props.id" in paths(errors_of(doc(bad_type), mode="writable"))
    assert "$.content[0].props.id" in paths(
        errors_of(
            doc({"type": "Text", "props": {"id": "Text-1", "text": "x", "align": "left"}}),
            mode="writable",
        )
    )
    assert "$.content[1].props.id" in paths(
        errors_of(doc(good, copy.deepcopy(good)), mode="writable")
    )
    assert "$.content[0].readOnly" in paths(
        errors_of(doc({**good, "readOnly": {}}), mode="writable")
    )


def test_writable_root_props_and_top_level_keys():
    ok = doc(
        block("Divider"),
        root={"backgroundColor": "#fff", "fontFamily": "Inter", "contentWidth": "960px"},
    )
    assert validate_page_content(ok, mode="writable") == ok
    bad = doc(root={"fontFamily": "Comic Sans", "bogus": 1, "note": "ui only"})
    assert sorted(paths(errors_of(bad, mode="writable"))) == [
        "$.root.props.bogus",
        "$.root.props.fontFamily",
    ]
    assert "$.extra" in paths(errors_of({**ok, "extra": 1}, mode="writable"))


def test_writable_zones_only_if_unchanged():
    zoned = doc()
    zoned["zones"] = {"a:b": [block("Text", text="x", align="left")]}
    assert "$.zones" in paths(errors_of(zoned, mode="writable"))
    assert validate_page_content(zoned, mode="writable", previous=zoned) == zoned


def test_invalid_mode():
    with pytest.raises(ValueError):
        validate_page_content(doc(), mode="nope")  # type: ignore[arg-type]


def test_error_serialization():
    err = None
    try:
        validate_page_content({"content": [{"type": "X", "props": {"id": "a"}}]}, mode="editor")
    except PageContentValidationError as exc:
        err = exc
    assert err is not None and err.to_list()[0]["path"] == "$.content[0].type"
    assert "$.content[0].type" in str(err)


# -- image filenames ----------------------------------------------------------


def test_collect_image_filenames():
    content = doc(
        block("Image", image="a.jpg", alt=""),
        block("Image", image="", alt=""),
        block(
            "Grid",
            numColumns=1,
            gap=0,
            items=[
                block("Card", image="b.png"),
                block("Image", image="a.jpg"),
                block(
                    "Flex",
                    direction="row",
                    justifyContent="start",
                    gap=0,
                    wrap="wrap",
                    items=[block("Image", image="c.webp")],
                ),
            ],
        ),
        block("Hero", title="t", image={"mode": "inline", "url": "d.jpg"}, buttons=[]),
        block("Hero", title="t", image={"mode": "inline", "url": ""}, buttons=[]),
        block("Text", text="x", image="not-an-image-prop"),
    )
    content["zones"] = {"z": [block("Image", image="e.jpg")]}
    assert collect_image_filenames(content) == ["a.jpg", "b.png", "c.webp", "d.jpg", "e.jpg"]
    assert collect_image_filenames({"content": "bad"}) == []
    assert collect_image_filenames(None) == []


def test_schema_file_is_valid_json_with_every_example():
    json.dumps(SCHEMA)
    assert set(BLOCKS) >= set(WRITABLE) and WRITABLE
    for name, spec in BLOCKS.items():
        assert spec["example"]["type"] == name
        assert spec["description"]


def test_writable_keeps_unchanged_legacy_blocks_verbatim():
    legacy = {
        "type": "Space",
        "props": {"id": "Space-about-top", "size": "36px", "direction": "vertical"},
    }
    previous = doc(legacy)
    assert (
        validate_page_content(copy.deepcopy(previous), mode="writable", previous=previous)
        == previous
    )
    # Editing it makes it a changed block, which must meet the strict rules.
    edited = copy.deepcopy(previous)
    edited["content"][0]["props"]["size"] = "37px"
    assert paths(errors_of(edited, mode="writable", previous=previous)) == [
        "$.content[0].props.size"
    ]
    # An unchanged block still gets its HTML sanitized and hrefs checked.
    dirty = doc(block("RichText", richtext="<p>a</p><script>x</script>"))
    cleaned = validate_page_content(copy.deepcopy(dirty), mode="writable", previous=dirty)
    assert cleaned["content"][0]["props"]["richtext"] == "<p>a</p>"


def test_writable_new_blocks_cannot_reuse_ids():
    existing = block("Text", text="x", align="left")
    clone = copy.deepcopy(existing)
    assert "$.content[1].props.id" in paths(
        errors_of(doc(existing, clone), mode="writable", previous=doc(existing))
    )


def test_validator_accepts_curated_seed_templates():
    import importlib.util
    from pathlib import Path

    path = (
        Path(__file__).parents[3]
        / "migrations/versions/a7c9e2d4f1b8_seed_curated_page_templates.py"
    )
    spec = importlib.util.spec_from_file_location("seed_templates", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.TEMPLATES
    for template in module.TEMPLATES:
        validate_page_content(template["page_content"], mode="editor")
        previous = template["page_content"]
        assert validate_page_content(copy.deepcopy(previous), mode="writable", previous=previous)[
            "content"
        ]


def test_editor_accepts_the_empty_document_a_new_page_is_stored_as():
    assert validate_page_content({}, mode="editor") == {}


def test_editor_still_rejects_a_content_that_is_not_a_list():
    assert paths(errors_of({"content": None}, mode="editor")) == ["$.content"]
    assert paths(errors_of({"content": {}}, mode="editor")) == ["$.content"]


def test_writable_still_requires_content():
    assert paths(errors_of({}, mode="writable")) == ["$.content"]
