import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { parseInlineTokens } from "./inline-format"

describe("parseInlineTokens", () => {
  it("preserves math underscores without triggering italic parsing", () => {
    const tokens = parseInlineTokens("$O(n \\times log_{2}(n))$ and $O(n^2)$")
    assert.deepEqual(tokens, [
      { type: "math", latex: "O(n \\times log_{2}(n))", displayMode: false },
      { type: "text", value: " and " },
      { type: "math", latex: "O(n^2)", displayMode: false },
    ])
  })

  it("parses links, bold, inline code, and line breaks inside table cells", () => {
    const tokens = parseInlineTokens(
      "Faster ($O(n \\times log(n))$): [Merge Sort](#merge-sort)<br>**Stability**: `Yes`\nNext"
    )
    assert.deepEqual(tokens, [
      { type: "text", value: "Faster (" },
      { type: "math", latex: "O(n \\times log(n))", displayMode: false },
      { type: "text", value: "): " },
      {
        type: "link",
        href: "#merge-sort",
        children: [{ type: "text", value: "Merge Sort" }],
      },
      { type: "break" },
      { type: "bold", children: [{ type: "text", value: "Stability" }] },
      { type: "text", value: ": " },
      { type: "code", value: "Yes" },
      { type: "break" },
      { type: "text", value: "Next" },
    ])
  })

  it("drops dangerous link schemes to plain text", () => {
    const tokens = parseInlineTokens("[Click](javascript:alert(1))")
    assert.deepEqual(tokens, [{ type: "text", value: "Click" }])
  })
})
