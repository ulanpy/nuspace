import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  escapeHtml,
  findMathSpans,
  renderMathToHtml,
  slugifyHeading,
} from "./math"

describe("findMathSpans", () => {
  it("detects inline and display math spans", () => {
    const text =
      "Best case is $O(n)$ and worst is ($O(n^2)$): then $$O(n \\times k)$$."
    const spans = findMathSpans(text)
    assert.deepEqual(
      spans.map((s) => ({
        latex: s.latex,
        displayMode: s.displayMode,
        raw: text.slice(s.from, s.to),
      })),
      [
        { latex: "O(n)", displayMode: false, raw: "$O(n)$" },
        { latex: "O(n^2)", displayMode: false, raw: "$O(n^2)$" },
        { latex: "O(n \\times k)", displayMode: true, raw: "$$O(n \\times k)$$" },
      ]
    )
  })

  it("handles single-char variables, subscripts, and nbsp before $", () => {
    const text = "Here $n$ and $k$ and only\u00a0$O(log_{2}(n))$."
    const spans = findMathSpans(text)
    assert.deepEqual(
      spans.map((s) => s.latex),
      ["n", "k", "O(log_{2}(n))"]
    )
  })

  it("ignores escaped dollars and currency false positives", () => {
    const text = "Price is \\$50 or $5 to $10 or $5+$10."
    assert.deepEqual(findMathSpans(text), [])
  })

  it("supports multiline block math", () => {
    const text = "$$\nO(n \\times log(n))\n$$"
    const spans = findMathSpans(text)
    assert.equal(spans.length, 1)
    assert.equal(spans[0].displayMode, true)
    assert.equal(spans[0].latex, "O(n \\times log(n))")
  })
})

describe("renderMathToHtml", () => {
  it("renders KaTeX markup for inline and display math", () => {
    const inline = renderMathToHtml("O(n^2)", false)
    assert.ok(inline.includes("katex"))
    const block = renderMathToHtml("O(n \\times k)", true)
    assert.ok(block.includes("katex-display"))
  })
})

describe("slugifyHeading", () => {
  it("matches Markdown anchor slugs", () => {
    assert.equal(slugifyHeading("Bubble Sort"), "bubble-sort")
    assert.equal(
      slugifyHeading("Data Location (RAM vs. Disk)"),
      "data-location-ram-vs-disk"
    )
    assert.equal(
      slugifyHeading("Comparison vs. Non-Comparison"),
      "comparison-vs-non-comparison"
    )
  })
})

describe("escapeHtml", () => {
  it("escapes HTML special characters", () => {
    assert.equal(
      escapeHtml(`<a href="x">A & 'B'</a>`),
      "&lt;a href=&quot;x&quot;&gt;A &amp; &#39;B&#39;&lt;/a&gt;"
    )
  })
})
