import { Fragment, type ReactNode } from "react"

import {
  parseInlineTokens,
  type InlineToken,
} from "@/components/shared/page-editor/blocks/_lib/inline-format"
import { renderMathToHtml } from "@/components/shared/page-editor/blocks/_lib/math"
import { safeHref } from "@/components/shared/page-editor/blocks/_lib/sanitize"

function renderToken(token: InlineToken, key: number): ReactNode {
  switch (token.type) {
    case "text":
      return <Fragment key={key}>{token.value}</Fragment>
    case "break":
      return <br key={key} />
    case "code":
      return (
        <code key={key} className="nuspace-inline-code">
          {token.value}
        </code>
      )
    case "math": {
      const html = renderMathToHtml(token.latex, token.displayMode)
      return (
        <span
          key={key}
          className={
            token.displayMode ? "nuspace-math-block" : "nuspace-math-inline"
          }
          // oxlint-disable-next-line react/no-danger -- KaTeX with trust:false produces safe math markup
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )
    }
    case "bold":
      return (
        <strong key={key}>
          {token.children.map((child, i) => renderToken(child, i))}
        </strong>
      )
    case "italic":
      return (
        <em key={key}>
          {token.children.map((child, i) => renderToken(child, i))}
        </em>
      )
    case "strike":
      return (
        <s key={key}>
          {token.children.map((child, i) => renderToken(child, i))}
        </s>
      )
    case "link": {
      const href = safeHref(token.href)
      if (!href) {
        return (
          <Fragment key={key}>
            {token.children.map((child, i) => renderToken(child, i))}
          </Fragment>
        )
      }
      const isExternal = /^https?:\/\//i.test(href)
      return (
        <a
          key={key}
          href={href}
          target={isExternal ? "_blank" : undefined}
          rel={isExternal ? "noopener noreferrer" : undefined}
        >
          {token.children.map((child, i) => renderToken(child, i))}
        </a>
      )
    }
    default:
      return null
  }
}

export function InlineFormattedText({ text }: { text: string }) {
  const tokens = parseInlineTokens(text)
  return <>{tokens.map((token, index) => renderToken(token, index))}</>
}
