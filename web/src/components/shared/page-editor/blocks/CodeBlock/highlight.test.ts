import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  codeLanguageLabel,
  highlightCode,
  normalizeCodeLanguage,
} from "./highlight"

describe("normalizeCodeLanguage", () => {
  it("normalizes fence strings with metadata and aliases", () => {
    assert.equal(normalizeCodeLanguage("python {linenos=inline}"), "python")
    assert.equal(normalizeCodeLanguage("py"), "python")
    assert.equal(normalizeCodeLanguage("tsx"), "typescript")
    assert.equal(normalizeCodeLanguage("sh"), "bash")
    assert.equal(normalizeCodeLanguage("unknown-lang"), "plaintext")
    assert.equal(normalizeCodeLanguage(""), "plaintext")
  })

  it("returns readable labels", () => {
    assert.equal(codeLanguageLabel("python"), "Python")
    assert.equal(codeLanguageLabel("plaintext"), "Plain text")
  })
})

describe("highlightCode", () => {
  it("highlights Python code with hljs spans", () => {
    const html = highlightCode("def bubbleSort(arr):\n  return arr", "python")
    assert.ok(html.includes("hljs-keyword"))
    assert.ok(html.includes("bubbleSort"))
  })

  it("escapes HTML for plaintext", () => {
    assert.equal(
      highlightCode("<div>hi</div>", "plaintext"),
      "&lt;div&gt;hi&lt;/div&gt;"
    )
  })
})
