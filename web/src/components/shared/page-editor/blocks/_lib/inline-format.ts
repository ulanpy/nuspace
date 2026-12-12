import { findMathSpans } from "./math"
import { isSafeHref } from "./sanitize"

export type InlineToken =
  | { type: "text"; value: string }
  | { type: "break" }
  | { type: "code"; value: string }
  | { type: "math"; latex: string; displayMode: boolean }
  | { type: "bold"; children: InlineToken[] }
  | { type: "italic"; children: InlineToken[] }
  | { type: "strike"; children: InlineToken[] }
  | { type: "link"; href: string; children: InlineToken[] }

type PlaceholderMap = Map<string, InlineToken>

const BR_PATTERN = /<br\s*\/?>|\n/gi

function makeSentinel(index: number): string {
  return `\uE000TOK${index}\uE001`
}

function splitBreaks(text: string, out: InlineToken[]): void {
  let lastIndex = 0
  BR_PATTERN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = BR_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push({ type: "text", value: text.slice(lastIndex, match.index) })
    }
    out.push({ type: "break" })
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < text.length) {
    out.push({ type: "text", value: text.slice(lastIndex) })
  }
}

function restoreSentinels(text: string, placeholders: PlaceholderMap): InlineToken[] {
  const tokens: InlineToken[] = []
  const sentinelPattern = /\uE000TOK(\d+)\uE001/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = sentinelPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      splitBreaks(text.slice(lastIndex, match.index), tokens)
    }
    const stored = placeholders.get(match[0])
    if (stored) {
      tokens.push(stored)
    }
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    splitBreaks(text.slice(lastIndex), tokens)
  }

  return tokens
}

function protectCodeAndMath(
  input: string,
  placeholders: PlaceholderMap
): string {
  let nextIndex = 0
  const reserve = (token: InlineToken): string => {
    const key = makeSentinel(nextIndex)
    nextIndex += 1
    placeholders.set(key, token)
    return key
  }

  // 1. Protect inline code spans (`...`) first so `$` inside code is untouched.
  let withCode = ""
  let i = 0
  while (i < input.length) {
    if (input[i] === "`") {
      let tickCount = 1
      while (input[i + tickCount] === "`") {
        tickCount += 1
      }
      const fence = "`".repeat(tickCount)
      const closeIndex = input.indexOf(fence, i + tickCount)
      if (closeIndex !== -1) {
        let code = input.slice(i + tickCount, closeIndex)
        if (code.length >= 2 && code.startsWith(" ") && code.endsWith(" ")) {
          code = code.slice(1, -1)
        }
        withCode += reserve({ type: "code", value: code })
        i = closeIndex + tickCount
        continue
      }
    }
    withCode += input[i]
    i += 1
  }

  // 2. Protect math spans ($...$ and $$...$$) before emphasis/link parsing.
  const mathSpans = findMathSpans(withCode)
  if (mathSpans.length === 0) {
    return withCode
  }

  let withMath = ""
  let cursor = 0
  for (const span of mathSpans) {
    if (span.from > cursor) {
      withMath += withCode.slice(cursor, span.from)
    }
    withMath += reserve({
      type: "math",
      latex: span.latex,
      displayMode: span.displayMode,
    })
    cursor = span.to
  }
  if (cursor < withCode.length) {
    withMath += withCode.slice(cursor)
  }

  return withMath
}

function findClosingDelimiter(
  text: string,
  delimiter: string,
  startFrom: number
): number {
  let idx = startFrom
  while (idx <= text.length - delimiter.length) {
    if (text[idx] === "\\") {
      idx += 2
      continue
    }
    if (text.startsWith(delimiter, idx)) {
      if (delimiter === "*" && text[idx + 1] === "*") {
        idx += 2
        continue
      }
      return idx
    }
    idx += 1
  }
  return -1
}

function findClosingParen(text: string, openParenIndex: number): number {
  let depth = 1
  for (let i = openParenIndex + 1; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === "\\") {
      i += 1
      continue
    }
    if (ch === "(") {
      depth += 1
    } else if (ch === ")") {
      depth -= 1
      if (depth === 0) return i
    } else if (ch === "\n") {
      return -1
    }
  }
  return -1
}

function parseFormatted(
  text: string,
  placeholders: PlaceholderMap
): InlineToken[] {
  const out: InlineToken[] = []
  let i = 0
  let textBuffer = ""

  const flushText = () => {
    if (!textBuffer) return
    out.push(...restoreSentinels(textBuffer, placeholders))
    textBuffer = ""
  }

  while (i < text.length) {
    // Escaped character
    if (text[i] === "\\" && i + 1 < text.length) {
      const escaped = text[i + 1]
      if (/[\\`*_{}[\]()#+\-.!~$]/.test(escaped)) {
        textBuffer += escaped
        i += 2
        continue
      }
    }

    // Link: [label](href)
    if (text[i] === "[") {
      const closeBracket = text.indexOf("]", i + 1)
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = findClosingParen(text, closeBracket + 1)
        if (closeParen !== -1) {
          const label = text.slice(i + 1, closeBracket)
          const href = text.slice(closeBracket + 2, closeParen).trim()
          flushText()
          if (isSafeHref(href)) {
            out.push({
              type: "link",
              href,
              children: parseFormatted(label, placeholders),
            })
          } else {
            out.push(...parseFormatted(label, placeholders))
          }
          i = closeParen + 1
          continue
        }
      }
    }

    // Bold: **...**
    if (text.startsWith("**", i)) {
      const close = findClosingDelimiter(text, "**", i + 2)
      if (close !== -1 && close > i + 2) {
        flushText()
        out.push({
          type: "bold",
          children: parseFormatted(text.slice(i + 2, close), placeholders),
        })
        i = close + 2
        continue
      }
    }

    // Strikethrough: ~~...~~
    if (text.startsWith("~~", i)) {
      const close = findClosingDelimiter(text, "~~", i + 2)
      if (close !== -1 && close > i + 2) {
        flushText()
        out.push({
          type: "strike",
          children: parseFormatted(text.slice(i + 2, close), placeholders),
        })
        i = close + 2
        continue
      }
    }

    // Italic: *...*
    if (text[i] === "*" && text[i + 1] !== "*") {
      const close = findClosingDelimiter(text, "*", i + 1)
      if (close !== -1 && close > i + 1) {
        flushText()
        out.push({
          type: "italic",
          children: parseFormatted(text.slice(i + 1, close), placeholders),
        })
        i = close + 1
        continue
      }
    }

    textBuffer += text[i]
    i += 1
  }

  flushText()
  return out
}

/**
 * Tokenizes inline Markdown (code, KaTeX math, bold, italic, strikethrough,
 * safe links, and `<br>` / `\n` line breaks) for Table cells and rich prose.
 */
export function parseInlineTokens(input: string): InlineToken[] {
  if (!input) return []
  const placeholders: PlaceholderMap = new Map()
  const protectedText = protectCodeAndMath(input, placeholders)
  return parseFormatted(protectedText, placeholders)
}
