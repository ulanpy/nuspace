import { renderToString } from "katex"

export type MathSpan = {
  from: number
  to: number
  latex: string
  displayMode: boolean
}

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    backslashes += 1
  }
  return backslashes % 2 === 1
}

/**
 * Finds `$$...$$` display math and `$...$` inline math spans in plain text,
 * skipping escaped `\$` and guarding against common currency false positives
 * such as `$5 to $10` or `$5+$10`.
 */
export function findMathSpans(text: string): MathSpan[] {
  const spans: MathSpan[] = []
  let i = 0

  while (i < text.length) {
    if (text[i] !== "$" || isEscaped(text, i)) {
      i += 1
      continue
    }

    // Block math: $$...$$ (can span newlines)
    if (text[i + 1] === "$") {
      let close = i + 2
      let matched = false
      while (close < text.length - 1) {
        if (
          text[close] === "$" &&
          text[close + 1] === "$" &&
          !isEscaped(text, close)
        ) {
          const inner = text.slice(i + 2, close).trim()
          if (inner.length > 0) {
            spans.push({
              from: i,
              to: close + 2,
              latex: inner,
              displayMode: true,
            })
            i = close + 2
            matched = true
            break
          }
        }
        close += 1
      }
      if (!matched) {
        i += 2
      }
      continue
    }

    // Inline math: $...$ (single line, no leading/trailing whitespace, not followed by digit)
    const nextChar = text[i + 1]
    if (!nextChar || /\s/.test(nextChar) || nextChar === "\n") {
      i += 1
      continue
    }

    let close = i + 1
    let matched = false
    while (close < text.length) {
      const ch = text[close]
      if (ch === "\n") {
        break
      }
      if (ch === "$" && !isEscaped(text, close)) {
        if (text[close + 1] === "$") {
          // Avoid consuming half of a $$ delimiter as an inline close.
          close += 2
          continue
        }
        const prevChar = text[close - 1]
        const afterChar = text[close + 1] ?? ""
        if (
          close > i + 1 &&
          prevChar !== undefined &&
          !/\s/.test(prevChar) &&
          !/\d/.test(afterChar)
        ) {
          const inner = text.slice(i + 1, close)
          spans.push({
            from: i,
            to: close + 1,
            latex: inner,
            displayMode: false,
          })
          i = close + 1
          matched = true
          break
        }
      }
      close += 1
    }

    if (!matched) {
      i += 1
    }
  }

  return spans
}

export function renderMathToHtml(latex: string, displayMode: boolean): string {
  return renderToString(latex, {
    displayMode,
    throwOnError: false,
    strict: false,
    trust: false,
  })
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}
