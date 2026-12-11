import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"

import { ExternalLink } from "@/components/shared/external-link"
import { cn } from "@/lib/utils"

/**
 * Renders the descriptions that `markdown-toolbar.tsx` helps people write.
 *
 * Without this the toolbar is a trap: the author sees a **Bold** button, uses
 * it, and every reader gets literal asterisks. The first pass of the rebuild
 * rendered descriptions as `whitespace-pre-line` text, so every event and
 * event carried over from the old app showed its markup.
 *
 * `react-markdown` builds React elements rather than HTML, so there is no
 * `dangerouslySetInnerHTML` anywhere in the path and a description containing
 * `<script>` renders as the text it is. That property is the reason to use a
 * real parser here rather than a handful of regexes over the six constructs the
 * toolbar emits — descriptions are user input, and people paste into them.
 *
 * `jsx-a11y/anchor-has-content` and `heading-has-content` are switched off for
 * this file in `.oxlintrc.json`. These are renderer overrides: react-markdown
 * supplies the children at render time from the parsed document, so the lint
 * rules see an empty `<a>` that never exists at runtime. An empty link or
 * heading here would mean an empty one in the source text.
 */

const LINK_CLASS =
  "font-medium wrap-break-word text-primary underline underline-offset-3"

/** True when `href` points off Nuspace (absolute http(s) to a foreign host). */
function isExternalHref(href: string | undefined): href is string {
  if (!href || !/^https?:\/\//i.test(href)) return false
  try {
    const host = new URL(href).hostname.toLowerCase()
    if (host === "localhost" || host === "127.0.0.1") return false
    return host !== "nuspace.kz" && !host.endsWith(".nuspace.kz")
  } catch {
    return false
  }
}

const components: Components = {
  p: ({ className, ...props }) => (
    <p
      {...props}
      className={cn("leading-relaxed wrap-break-word", className)}
    />
  ),

  a: ({ className, href, node: _node, children, ...props }) =>
    isExternalHref(href) ? (
      <ExternalLink
        {...props}
        href={href}
        className={cn(LINK_CLASS, className)}
      >
        {children}
      </ExternalLink>
    ) : (
      <a {...props} href={href} className={cn(LINK_CLASS, className)}>
        {children}
      </a>
    ),

  ul: ({ className, ...props }) => (
    <ul {...props} className={cn("list-disc space-y-1 pl-5", className)} />
  ),

  ol: ({ className, ...props }) => (
    <ol {...props} className={cn("list-decimal space-y-1 pl-5", className)} />
  ),

  /**
   * Headings inside a description are demoted: the page already has an `h1`
   * for the entity's name and an `h2` for "About", so a `##` written by an
   * author must not compete with either in the document outline.
   */
  h1: ({ className, ...props }) => (
    <h3 {...props} className={cn("text-lg font-semibold", className)} />
  ),
  h2: ({ className, ...props }) => (
    <h3 {...props} className={cn("text-base font-semibold", className)} />
  ),
  h3: ({ className, ...props }) => (
    <h4 {...props} className={cn("text-base font-medium", className)} />
  ),

  blockquote: ({ className, ...props }) => (
    <blockquote
      {...props}
      className={cn("border-l-2 border-border pl-3 italic", className)}
    />
  ),

  code: ({ className, ...props }) => (
    <code
      {...props}
      className={cn(
        "rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]",
        className
      )}
    />
  ),

  hr: ({ className, ...props }) => (
    <hr {...props} className={cn("border-border", className)} />
  ),

  // GFM tables, which nobody authors deliberately but which arrive pasted.
  table: ({ className, ...props }) => (
    <div className="overflow-x-auto">
      <table {...props} className={cn("w-full text-sm", className)} />
    </div>
  ),
  th: ({ className, ...props }) => (
    <th
      {...props}
      className={cn("border border-border px-2 py-1 text-left", className)}
    />
  ),
  td: ({ className, ...props }) => (
    <td
      {...props}
      className={cn("border border-border px-2 py-1", className)}
    />
  ),
}

export function Markdown({
  children,
  className,
}: {
  children: string
  className?: string
}) {
  return (
    <div className={cn("space-y-3", className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  )
}
