/** Mirrors the backend's `CONTENT_TEXT_MAX_LENGTH`. */
export const CONTENT_TEXT_MAX_LENGTH = 100_000

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
}

/** Text of an HTML string: preserves `data-latex` math formulas, drops tags without gluing words together, and decodes common entities. */
export function stripHtml(value: string): string {
  return value
    .replace(
      /<(?:span|div)\b[^>]*\bdata-latex="([^"]*)"[^>]*>(?:<\/(?:span|div)>)?/gi,
      " $1 "
    )
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity])
}

// Keys whose strings are identifiers or styling, not words a reader sees.
const SKIPPED_KEYS = new Set([
  "id",
  "type",
  "className",
  "style",
  "href",
  "buttonHref",
  "src",
  "url",
  "icon",
  "iconPosition",
  "color",
  "background",
  "backgroundColor",
  "textColor",
  "accentColor",
  "fontFamily",
  "borderRadius",
  "contentWidth",
  "radius",
  "variant",
  "tone",
  "width",
  "thickness",
  "align",
  "justify",
  "direction",
  "size",
  "layout",
  "gap",
  "aspectRatio",
  "focalPoint",
  "fit",
  "wrap",
  "language",
  "theme",
  "showLineNumbers",
  "showHeader",
  "striped",
  "bordered",
  "compact",
  "alignments",
])

// Values that are styling or addresses: colors, CSS functions, URLs and paths, lengths.
const NON_TEXT_VALUE =
  /^(#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color-mix|color|var|calc|min|max|clamp|url|linear-gradient|radial-gradient|conic-gradient)\(.*\)|(https?:|mailto:|\/)\S*|-?\d+(\.\d+)?(px|rem|em|%|vh|vw|fr)?)$/i

function collect(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    const text = stripHtml(value).replace(/\s+/g, " ").trim()
    if (text && !NON_TEXT_VALUE.test(text)) out.push(text)
  } else if (Array.isArray(value)) {
    for (const item of value) collect(item, out)
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (!SKIPPED_KEYS.has(key)) collect(child, out)
    }
  }
}

/**
 * The text inside a Puck document, for search. Walks every string prop at every
 * depth, so a `Grid` or `Flex` slot (an array of `{ type, props }`) is
 * recursed into like any other value, and strips HTML from `RichText` and
 * `Hero` descriptions. Capped at what the backend accepts.
 */
export function pageContentText(data: unknown): string {
  const out: string[] = []
  collect(data, out)
  return out.join(" ").slice(0, CONTENT_TEXT_MAX_LENGTH)
}
