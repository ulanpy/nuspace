import hljs from "highlight.js/lib/core"
import bash from "highlight.js/lib/languages/bash"
import c from "highlight.js/lib/languages/c"
import cpp from "highlight.js/lib/languages/cpp"
import css from "highlight.js/lib/languages/css"
import go from "highlight.js/lib/languages/go"
import java from "highlight.js/lib/languages/java"
import javascript from "highlight.js/lib/languages/javascript"
import json from "highlight.js/lib/languages/json"
import markdown from "highlight.js/lib/languages/markdown"
import python from "highlight.js/lib/languages/python"
import rust from "highlight.js/lib/languages/rust"
import sql from "highlight.js/lib/languages/sql"
import typescript from "highlight.js/lib/languages/typescript"
import xml from "highlight.js/lib/languages/xml"
import yaml from "highlight.js/lib/languages/yaml"

import { escapeHtml } from "@/components/shared/page-editor/blocks/_lib/math"

hljs.registerLanguage("python", python)
hljs.registerLanguage("javascript", javascript)
hljs.registerLanguage("typescript", typescript)
hljs.registerLanguage("bash", bash)
hljs.registerLanguage("json", json)
hljs.registerLanguage("xml", xml)
hljs.registerLanguage("css", css)
hljs.registerLanguage("sql", sql)
hljs.registerLanguage("c", c)
hljs.registerLanguage("cpp", cpp)
hljs.registerLanguage("java", java)
hljs.registerLanguage("go", go)
hljs.registerLanguage("rust", rust)
hljs.registerLanguage("yaml", yaml)
hljs.registerLanguage("markdown", markdown)

export const CODE_LANGUAGE_OPTIONS = [
  { label: "Plain text", value: "plaintext" },
  { label: "Python", value: "python" },
  { label: "JavaScript", value: "javascript" },
  { label: "TypeScript", value: "typescript" },
  { label: "Bash / Shell", value: "bash" },
  { label: "JSON", value: "json" },
  { label: "HTML / XML", value: "xml" },
  { label: "CSS", value: "css" },
  { label: "SQL", value: "sql" },
  { label: "C", value: "c" },
  { label: "C++", value: "cpp" },
  { label: "Java", value: "java" },
  { label: "Go", value: "go" },
  { label: "Rust", value: "rust" },
  { label: "YAML", value: "yaml" },
  { label: "Markdown", value: "markdown" },
] as const

const LANGUAGE_ALIASES: Record<string, string> = {
  py: "python",
  python3: "python",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  html: "xml",
  htm: "xml",
  svg: "xml",
  "c++": "cpp",
  cxx: "cpp",
  cc: "cpp",
  hpp: "cpp",
  h: "c",
  yml: "yaml",
  md: "markdown",
  text: "plaintext",
  txt: "plaintext",
  plain: "plaintext",
}

const SUPPORTED_LANGUAGES: ReadonlySet<string> = new Set(
  CODE_LANGUAGE_OPTIONS.map((option) => option.value)
)

const LANGUAGE_LABELS: Record<string, string> = Object.fromEntries(
  CODE_LANGUAGE_OPTIONS.map((option) => [option.value, option.label])
)

export function normalizeCodeLanguage(raw?: string): string {
  if (!raw) return "plaintext"
  const firstToken = raw
    .trim()
    .split(/[\s{]+/)[0]
    ?.toLowerCase()
  if (!firstToken) return "plaintext"
  const mapped = LANGUAGE_ALIASES[firstToken] ?? firstToken
  return SUPPORTED_LANGUAGES.has(mapped) ? mapped : "plaintext"
}

export function codeLanguageLabel(lang?: string): string {
  const normalized = normalizeCodeLanguage(lang)
  return LANGUAGE_LABELS[normalized] ?? "Plain text"
}

export function highlightCode(code: string, language?: string): string {
  const normalized = normalizeCodeLanguage(language)
  if (!code) return ""
  if (normalized === "plaintext") {
    return escapeHtml(code)
  }
  try {
    return hljs.highlight(code, {
      language: normalized,
      ignoreIllegals: true,
    }).value
  } catch {
    return escapeHtml(code)
  }
}
