import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { pageContentText, stripHtml } from "./content-text.ts"

describe("stripHtml", () => {
  it("drops tags without gluing words together and decodes entities", () => {
    assert.equal(
      stripHtml("<p>Fencing</p><p>Tom &amp; Jerry&nbsp;club</p>")
        .replace(/\s+/g, " ")
        .trim(),
      "Fencing Tom & Jerry club"
    )
  })
})

describe("pageContentText", () => {
  it("collects string props from top-level blocks", () => {
    const data = {
      root: { props: { title: "Chess Club" } },
      content: [
        { type: "Heading", props: { id: "Heading-1", text: "Welcome" } },
      ],
    }
    assert.equal(pageContentText(data), "Chess Club Welcome")
  })

  it("recurses into nested Grid and Flex slots", () => {
    const data = {
      content: [
        {
          type: "Grid",
          props: {
            id: "Grid-1",
            items: [
              {
                type: "Flex",
                props: {
                  id: "Flex-2",
                  items: [
                    {
                      type: "Text",
                      props: { id: "Text-3", text: "deeply nested phrase" },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    }
    assert.equal(pageContentText(data), "deeply nested phrase")
  })

  it("strips HTML from RichText and Hero descriptions while keeping data-latex", () => {
    const data = {
      content: [
        {
          type: "RichText",
          props: {
            text: '<h2>Meetings</h2><p>Every <b>Friday</b> <span data-type="inline-math" data-latex="O(n^2)"></span></p><div data-type="block-math" data-latex="O(n \\times k)"></div>',
          },
        },
        {
          type: "Hero",
          props: { title: "Join", description: "<p>Open to <em>all</em></p>" },
        },
      ],
    }
    assert.equal(
      pageContentText(data),
      "Meetings Every Friday O(n^2) O(n \\times k) Join Open to all"
    )
  })

  it("skips identifiers and tolerates empty input", () => {
    assert.equal(
      pageContentText({ content: [{ type: "Space", props: { id: "Space-9" } }] }),
      ""
    )
    assert.equal(pageContentText(null), "")
    assert.equal(pageContentText({}), "")
  })

  it("skips styling and addresses but keeps alt text", () => {
    const data = {
      content: [
        {
          type: "Hero",
          props: {
            id: "Hero-1",
            title: "Robotics Club",
            align: "center",
            color: "#ff0000",
            href: "https://example.com",
            image: { url: "/media/a.png", alt: "Team at the finals" },
            padding: "16px",
          },
        },
      ],
    }
    assert.equal(pageContentText(data), "Robotics Club Team at the finals")
  })

  it("extracts text from Card, Callout, Accordion and blank page starter", () => {
    const data = {
      content: [
        {
          type: "Card",
          props: {
            id: "Card-1",
            badge: "Featured",
            title: "NU Merch Hoodie",
            subtitle: "12,000 KZT",
            description: "Heavyweight cotton",
            buttons: [{ label: "Order now", href: "https://t.me/merch" }],
          },
        },
        {
          type: "Callout",
          props: {
            id: "Callout-1",
            title: "Pickup",
            text: "Block 3 atrium",
            tone: "warning",
          },
        },
        {
          type: "Accordion",
          props: {
            id: "Accordion-1",
            items: [{ question: "Delivery?", answer: "On campus only" }],
          },
        },
        {
          type: "Divider",
          props: { id: "Divider-1", thickness: "1px", width: "full" },
        },
        {
          type: "CodeBlock",
          props: {
            id: "CodeBlock-1",
            code: "print(42)",
            language: "python",
            filename: "demo.py",
            showLineNumbers: true,
            theme: "dark",
          },
        },
        {
          type: "Table",
          props: {
            id: "Table-1",
            caption: "Timings",
            tableData: {
              headers: ["Best", "Worst"],
              rows: [["O(n)", "O(n^2)"]],
              alignments: ["left", "right"],
            },
            showHeader: true,
            striped: true,
            bordered: true,
            compact: false,
          },
        },
      ],
    }
    assert.equal(
      pageContentText(data),
      "Featured NU Merch Hoodie 12,000 KZT Heavyweight cotton Order now Pickup Block 3 atrium Delivery? On campus only print(42) demo.py Timings Best Worst O(n) O(n^2)"
    )
  })
})

// Shared with the backend's `test_content_text.py`, so both stay in lockstep.
// Cases over the length cap carry a small `generate` spec instead of a huge
// inline document; both test suites expand it the same way at runtime.
type Generator =
  | { kind: "repeat_text"; unit: string; count: number; suffix?: string }
  | { kind: "repeat_items"; unit: string; count: number }

type Fixture = {
  name: string
  page_content?: unknown
  expected?: string
  generate?: Generator
  // Lengths are UTF-16 code units (what JS `slice` and the cap count).
  expected_length?: number
  expected_sha256?: string
  expected_head?: string
  expected_tail?: string
}

function expand(spec: Generator): unknown {
  if (spec.kind === "repeat_text") {
    return { text: spec.unit.repeat(spec.count) + (spec.suffix ?? "") }
  }
  return { items: Array<string>(spec.count).fill(spec.unit) }
}

const fixtures = JSON.parse(
  readFileSync(new URL("./content-text.fixtures.json", import.meta.url), "utf8")
) as Fixture[]

describe("pageContentText golden fixtures", () => {
  for (const fixture of fixtures) {
    it(fixture.name, () => {
      if (!fixture.generate) {
        assert.equal(pageContentText(fixture.page_content), fixture.expected)
        return
      }
      const result = pageContentText(expand(fixture.generate))
      assert.equal(result.length, fixture.expected_length)
      assert.equal(
        createHash("sha256").update(result, "utf8").digest("hex"),
        fixture.expected_sha256
      )
      assert.equal(result.slice(0, 40), fixture.expected_head)
      assert.equal(result.slice(-40), fixture.expected_tail)
    })
  }
})
