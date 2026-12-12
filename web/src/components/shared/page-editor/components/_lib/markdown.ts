import type {
  Blockquote,
  Code,
  Heading,
  List,
  ListItem,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
  Table,
  Yaml,
} from "mdast"
import remarkFrontmatter from "remark-frontmatter"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import remarkParse from "remark-parse"
import { unified } from "unified"

import { escapeHtml } from "@/components/shared/page-editor/blocks/_lib/math"
import {
  isSafeHref,
  safeHref,
} from "@/components/shared/page-editor/blocks/_lib/sanitize"
import { normalizeCodeLanguage } from "@/components/shared/page-editor/blocks/CodeBlock/highlight"
import type { TableAlign } from "@/components/shared/page-editor/blocks/Table/types"

export type MarkdownImportSummary = {
  blockCount: number
  headings: number
  tables: number
  codeBlocks: number
  videos: number
  richTextBlocks: number
}

export type PuckBlock = {
  type: string
  props: Record<string, unknown>
}

export type MarkdownImportResult = {
  data: {
    root: { props: Record<string, unknown> }
    zones: Record<string, unknown>
    content: PuckBlock[]
  }
  title?: string
  description?: string
  summary: MarkdownImportSummary
}

const markdownParser = unified()
  .use(remarkParse)
  .use(remarkFrontmatter, ["yaml"])
  .use(remarkGfm)
  .use(remarkMath)

function makeBlockId(prefix: string, counter: number): string {
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : counter.toString(36)
  return `${prefix}-${counter}-${suffix}`
}

export function titleFromFilename(filename: string): string {
  const base = filename
    .replace(/\.(markdown|md|txt)$/i, "")
    .replace(/^\d{4}-\d{2}-\d{2}-/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  return base || "Imported Page"
}

function stripOptionalQuotes(value: string): string {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function parseFrontmatterYaml(yamlNode: Yaml): {
  title?: string
  description?: string
} {
  let title: string | undefined
  let description: string | undefined
  for (const line of yamlNode.value.split("\n")) {
    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line)
    if (!match) continue
    const key = match[1].toLowerCase()
    const val = stripOptionalQuotes(match[2])
    if (key === "title" && val) title = val
    if (key === "description" && val) description = val
  }
  return { title, description }
}

function collectDefinitions(tree: Root): Map<string, string> {
  const definitions = new Map<string, string>()
  const visit = (nodes: readonly RootContent[]) => {
    for (const node of nodes) {
      if (node.type === "definition") {
        definitions.set(node.identifier.toLowerCase(), node.url)
      } else if ("children" in node && Array.isArray(node.children)) {
        visit(node.children)
      }
    }
  }
  visit(tree.children)
  return definitions
}

function parseFenceMetadata(codeNode: Code): {
  language: string
  filename: string
  hasLineNumbersFlag: boolean
} {
  const info = [codeNode.lang ?? "", codeNode.meta ?? ""].join(" ").trim()
  const filenameMatch = /(?:title|filename)=["']([^"']+)["']/i.exec(info)
  const hasLineNumbersFlag = /linenos\s*=/i.test(info)
  return {
    language: normalizeCodeLanguage(info),
    filename: filenameMatch?.[1] ?? "",
    hasLineNumbersFlag,
  }
}

function parseMediaShortcode(
  rawText: string
): { url: string; kind: "video" } | null {
  const trimmed = rawText.trim()
  const ytMatch =
    /^\{\{[<%]\s*youtube\s+(?:id=["']?)?([A-Za-z0-9_-]{6,})["']?\s*[>%]\}\}$/i.exec(
      trimmed
    )
  if (ytMatch) {
    return {
      kind: "video",
      url: `https://www.youtube.com/watch?v=${ytMatch[1]}`,
    }
  }

  const vimeoMatch =
    /^\{\{[<%]\s*vimeo\s+(?:id=["']?)?(\d+)["']?\s*[>%]\}\}$/i.exec(trimmed)
  if (vimeoMatch) {
    return {
      kind: "video",
      url: `https://vimeo.com/${vimeoMatch[1]}`,
    }
  }

  return null
}

function phrasingToPlainText(nodes: readonly PhrasingContent[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text":
        case "inlineCode":
        case "inlineMath":
          return node.value
        case "image":
        case "imageReference":
          return node.alt ?? ""
        case "break":
          return " "
        default:
          return "children" in node && Array.isArray(node.children)
            ? phrasingToPlainText(node.children)
            : ""
      }
    })
    .join("")
    .trim()
}

function phrasingToTableCell(
  nodes: readonly PhrasingContent[],
  definitions: ReadonlyMap<string, string>
): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text":
          return node.value
        case "break":
          return "\n"
        case "html":
          return /^<br\s*\/?>$/i.test(node.value.trim()) ? "\n" : ""
        case "inlineCode": {
          const fence = node.value.includes("`") ? "``" : "`"
          return `${fence}${node.value}${fence}`
        }
        case "inlineMath":
          return `$${node.value}$`
        case "strong":
          return `**${phrasingToTableCell(node.children, definitions)}**`
        case "emphasis":
          return `*${phrasingToTableCell(node.children, definitions)}*`
        case "delete":
          return `~~${phrasingToTableCell(node.children, definitions)}~~`
        case "link": {
          const label = phrasingToTableCell(node.children, definitions)
          return isSafeHref(node.url) ? `[${label}](${node.url})` : label
        }
        case "linkReference": {
          const label = phrasingToTableCell(node.children, definitions)
          const url = definitions.get(node.identifier.toLowerCase())
          return url && isSafeHref(url) ? `[${label}](${url})` : label
        }
        case "image":
        case "imageReference":
          return node.alt ?? ""
        default:
          return ""
      }
    })
    .join("")
    .trim()
}

function phrasingToRichHtml(
  nodes: readonly PhrasingContent[],
  definitions: ReadonlyMap<string, string>
): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text":
          return escapeHtml(node.value)
        case "break":
          return "<br>"
        case "html":
          return /^<br\s*\/?>$/i.test(node.value.trim()) ? "<br>" : ""
        case "inlineCode":
          return `<code>${escapeHtml(node.value)}</code>`
        case "inlineMath": {
          const latex = node.value.trim()
          return latex
            ? `<span data-type="inline-math" data-latex="${escapeHtml(latex)}"></span>`
            : ""
        }
        case "strong":
          return `<strong>${phrasingToRichHtml(node.children, definitions)}</strong>`
        case "emphasis":
          return `<em>${phrasingToRichHtml(node.children, definitions)}</em>`
        case "delete":
          return `<s>${phrasingToRichHtml(node.children, definitions)}</s>`
        case "link": {
          const inner = phrasingToRichHtml(node.children, definitions)
          const href = safeHref(node.url)
          return href ? `<a href="${escapeHtml(href)}">${inner}</a>` : inner
        }
        case "linkReference": {
          const inner = phrasingToRichHtml(node.children, definitions)
          const href = safeHref(definitions.get(node.identifier.toLowerCase()))
          return href ? `<a href="${escapeHtml(href)}">${inner}</a>` : inner
        }
        case "image": {
          const src = safeHref(node.url)
          return src
            ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(node.alt ?? "")}">`
            : escapeHtml(node.alt ?? "")
        }
        case "imageReference": {
          const src = safeHref(definitions.get(node.identifier.toLowerCase()))
          return src
            ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(node.alt ?? "")}">`
            : escapeHtml(node.alt ?? "")
        }
        default:
          return ""
      }
    })
    .join("")
}

function listItemToHtml(
  item: ListItem,
  definitions: ReadonlyMap<string, string>
): string {
  if (
    item.children.length === 1 &&
    item.children[0].type === "paragraph"
  ) {
    return `<li>${phrasingToRichHtml(item.children[0].children, definitions)}</li>`
  }
  const inner = blocksToRichHtml(item.children, definitions)
  return `<li>${inner}</li>`
}

function blocksToRichHtml(
  nodes: readonly RootContent[],
  definitions: ReadonlyMap<string, string>
): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "paragraph":
          return `<p>${phrasingToRichHtml(node.children, definitions)}</p>`
        case "math": {
          const latex = node.value.trim()
          return latex
            ? `<div data-type="block-math" data-latex="${escapeHtml(latex)}"></div>`
            : ""
        }
        case "blockquote":
          return `<blockquote>${blocksToRichHtml(node.children, definitions)}</blockquote>`
        case "list": {
          const tag = node.ordered ? "ol" : "ul"
          const items = node.children
            .map((child) => listItemToHtml(child, definitions))
            .join("")
          return `<${tag}>${items}</${tag}>`
        }
        case "code":
          return `<pre><code>${escapeHtml(node.value)}</code></pre>`
        case "heading":
          return `<h${node.depth}>${phrasingToRichHtml(node.children, definitions)}</h${node.depth}>`
        case "thematicBreak":
          return "<hr>"
        default:
          return ""
      }
    })
    .join("")
}

function extractStandaloneImage(
  node: Paragraph,
  definitions: ReadonlyMap<string, string>
): { url: string; alt: string } | null {
  if (node.children.length !== 1) return null
  const child = node.children[0]
  if (child.type === "image" && isSafeHref(child.url)) {
    return { url: child.url, alt: child.alt ?? "" }
  }
  if (child.type === "imageReference") {
    const url = definitions.get(child.identifier.toLowerCase())
    if (url && isSafeHref(url)) {
      return { url, alt: child.alt ?? "" }
    }
  }
  return null
}

function buildTableBlock(
  tableNode: Table,
  definitions: ReadonlyMap<string, string>,
  id: string
): PuckBlock {
  const allRows = tableNode.children.map((row) =>
    row.children.map((cell) => phrasingToTableCell(cell.children, definitions))
  )
  const rawHeaders = allRows[0] ?? []
  const rawBodyRows = allRows.slice(1)
  const rawAlignments = tableNode.align ?? []

  const colCount = Math.max(
    1,
    rawHeaders.length,
    rawAlignments.length,
    ...rawBodyRows.map((row) => row.length)
  )

  const headers = Array.from(
    { length: colCount },
    (_, col) => rawHeaders[col] ?? ""
  )
  const alignments: TableAlign[] = Array.from({ length: colCount }, (_, col) => {
    const align = rawAlignments[col]
    return align === "center" || align === "right" ? align : "left"
  })
  const rows =
    rawBodyRows.length > 0
      ? rawBodyRows.map((row) =>
          Array.from({ length: colCount }, (_, col) => row[col] ?? "")
        )
      : [Array.from({ length: colCount }, () => "")]

  return {
    type: "Table",
    props: {
      id,
      caption: "",
      tableData: { headers, rows, alignments },
      showHeader: true,
      striped: true,
      bordered: true,
      compact: false,
      layout: {
        grow: false,
        padding: "8px",
        spanCol: 1,
        spanRow: 1,
        paddingX: "16px",
      },
    },
  }
}

function buildHeadingBlock(node: Heading, id: string): {
  block: PuckBlock
  text: string
} {
  const text = phrasingToPlainText(node.children)
  return {
    text,
    block: {
      type: "Heading",
      props: {
        id,
        text,
        level: String(node.depth),
        size: 16,
        align: "left",
        layout: {
          grow: false,
          padding: "8px",
          spanCol: 1,
          spanRow: 1,
          paddingX: "16px",
        },
      },
    },
  }
}

/**
 * Converts a Markdown string to a Puck page document using the `remark`
 * (`mdast`) AST with GFM tables, YAML frontmatter, LaTeX math (`$...$` /
 * `$$...$$`), fenced code blocks, headings, lists, blockquotes, horizontal
 * rules, images, and YouTube/Vimeo shortcodes.
 */
export function parseMarkdownToPuck(
  markdown: string,
  options?: { fallbackTitle?: string }
): MarkdownImportResult {
  const normalized = markdown.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
  const tree = markdownParser.parse(normalized)
  const definitions = collectDefinitions(tree)

  let blockCounter = 0
  const nextId = (prefix: string) => {
    blockCounter += 1
    return makeBlockId(prefix, blockCounter)
  }

  const content: PuckBlock[] = [
    {
      type: "Space",
      props: {
        id: nextId("Space"),
        size: "40px",
        direction: "vertical",
      },
    },
  ]

  const summary: MarkdownImportSummary = {
    blockCount: 0,
    headings: 0,
    tables: 0,
    codeBlocks: 0,
    videos: 0,
    richTextBlocks: 0,
  }

  let proseHtmlChunks: string[] = []
  let frontmatterTitle: string | undefined
  let frontmatterDescription: string | undefined
  let firstH1: string | undefined
  let firstHeading: string | undefined

  const flushProse = () => {
    if (proseHtmlChunks.length === 0) return
    content.push({
      type: "RichText",
      props: {
        id: nextId("RichText"),
        richtext: proseHtmlChunks.join(""),
        size: 16,
        layout: {
          grow: false,
          padding: "4px",
          spanCol: 1,
          spanRow: 1,
          paddingX: "16px",
        },
      },
    })
    summary.richTextBlocks += 1
    proseHtmlChunks = []
  }

  for (const node of tree.children) {
    switch (node.type) {
      case "yaml": {
        const meta = parseFrontmatterYaml(node)
        if (meta.title) frontmatterTitle = meta.title
        if (meta.description) frontmatterDescription = meta.description
        break
      }

      case "definition":
        break

      case "heading": {
        flushProse()
        const { block, text } = buildHeadingBlock(node, nextId("Heading"))
        if (!firstHeading && text) firstHeading = text
        if (node.depth === 1 && !firstH1 && text) firstH1 = text
        content.push(block)
        summary.headings += 1
        break
      }

      case "thematicBreak":
        flushProse()
        content.push({
          type: "Divider",
          props: {
            id: nextId("Divider"),
            thickness: "1px",
            width: "full",
            align: "center",
            color: "",
            layout: {
              grow: false,
              padding: "8px",
              spanCol: 1,
              spanRow: 1,
              paddingX: "16px",
            },
          },
        })
        break

      case "code": {
        flushProse()
        const meta = parseFenceMetadata(node)
        content.push({
          type: "CodeBlock",
          props: {
            id: nextId("CodeBlock"),
            code: node.value,
            language: meta.language,
            filename: meta.filename,
            showLineNumbers:
              meta.hasLineNumbersFlag || node.value.includes("\n"),
            theme: "dark",
            layout: {
              grow: false,
              padding: "8px",
              spanCol: 1,
              spanRow: 1,
              paddingX: "16px",
            },
          },
        })
        summary.codeBlocks += 1
        break
      }

      case "table":
        flushProse()
        content.push(buildTableBlock(node, definitions, nextId("Table")))
        summary.tables += 1
        break

      case "math": {
        const latex = node.value.trim()
        if (latex) {
          proseHtmlChunks.push(
            `<div data-type="block-math" data-latex="${escapeHtml(latex)}"></div>`
          )
        }
        break
      }

      case "paragraph": {
        const rawShortcode = parseMediaShortcode(
          phrasingToPlainText(node.children)
        )
        if (rawShortcode) {
          flushProse()
          content.push({
            type: "Video",
            props: {
              id: nextId("Video"),
              url: rawShortcode.url,
              size: "m",
              layout: {
                grow: false,
                padding: "8px",
                spanCol: 1,
                spanRow: 1,
                paddingX: "16px",
              },
            },
          })
          summary.videos += 1
          break
        }

        const standaloneImage = extractStandaloneImage(node, definitions)
        if (standaloneImage) {
          flushProse()
          content.push({
            type: "Image",
            props: {
              id: nextId("Image"),
              image: standaloneImage.url,
              alt: standaloneImage.alt,
              aspectRatio: "original",
              focalPoint: "50% 50%",
              size: "m",
              fit: "cover",
              layout: {
                grow: false,
                padding: "8px",
                spanCol: 1,
                spanRow: 1,
                paddingX: "16px",
              },
            },
          })
          break
        }

        const html = phrasingToRichHtml(node.children, definitions)
        if (html) {
          proseHtmlChunks.push(`<p>${html}</p>`)
        }
        break
      }

      case "blockquote": {
        const bq: Blockquote = node
        const inner = blocksToRichHtml(bq.children, definitions)
        if (inner) {
          proseHtmlChunks.push(`<blockquote>${inner}</blockquote>`)
        }
        break
      }

      case "list": {
        const list: List = node
        const tag = list.ordered ? "ol" : "ul"
        const items = list.children
          .map((item) => listItemToHtml(item, definitions))
          .join("")
        if (items) {
          proseHtmlChunks.push(`<${tag}>${items}</${tag}>`)
        }
        break
      }

      case "html": {
        const media = parseMediaShortcode(node.value)
        if (media) {
          flushProse()
          content.push({
            type: "Video",
            props: {
              id: nextId("Video"),
              url: media.url,
              size: "m",
              layout: {
                grow: false,
                padding: "8px",
                spanCol: 1,
                spanRow: 1,
                paddingX: "16px",
              },
            },
          })
          summary.videos += 1
        }
        break
      }

      default:
        break
    }
  }

  flushProse()

  content.push({
    type: "Space",
    props: {
      id: nextId("Space"),
      size: "48px",
      direction: "vertical",
    },
  })

  summary.blockCount = content.filter((block) => block.type !== "Space").length

  const resolvedTitle =
    frontmatterTitle || firstH1 || options?.fallbackTitle || firstHeading

  return {
    title: resolvedTitle,
    description: frontmatterDescription,
    summary,
    data: {
      root: {
        props: {
          backgroundColor: "#ffffff",
          textColor: "",
          accentColor: "#1d4ed8",
          fontFamily: "Inter",
          borderRadius: "12px",
          contentWidth: "960px",
        },
      },
      zones: {},
      content,
    },
  }
}
