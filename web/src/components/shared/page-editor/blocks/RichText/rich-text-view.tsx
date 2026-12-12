import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"

import {
  findMathSpans,
  renderMathToHtml,
  slugifyHeading,
} from "@/components/shared/page-editor/blocks/_lib/math"

const SKIP_ANCESTOR_SELECTOR =
  "code, pre, .katex, [data-math-rendered], script, style"

function enhanceTipTapMathNodes(root: Element): void {
  const nodes = root.querySelectorAll(
    '[data-type="inline-math"][data-latex], [data-type="block-math"][data-latex]'
  )
  for (const el of nodes) {
    if (el.getAttribute("data-math-rendered") === "true") continue
    const latex = el.getAttribute("data-latex") ?? ""
    if (!latex) continue
    const displayMode = el.getAttribute("data-type") === "block-math"
    el.setAttribute("data-math-rendered", "true")
    el.classList.add(
      displayMode ? "nuspace-math-block" : "nuspace-math-inline"
    )
    el.innerHTML = renderMathToHtml(latex, displayMode)
  }
}

function enhanceTextNodeMathFallback(root: Element): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const candidates: Array<{
    node: Text
    spans: ReturnType<typeof findMathSpans>
  }> = []

  let current = walker.nextNode()
  while (current) {
    if (current instanceof Text) {
      const parentEl = current.parentElement
      if (
        parentEl &&
        !parentEl.closest(SKIP_ANCESTOR_SELECTOR) &&
        current.data.includes("$")
      ) {
        const spans = findMathSpans(current.data)
        if (spans.length > 0) {
          candidates.push({ node: current, spans })
        }
      }
    }
    current = walker.nextNode()
  }

  for (const { node, spans } of candidates) {
    const fragment = document.createDocumentFragment()
    const text = node.data
    let cursor = 0

    for (const span of spans) {
      if (span.from > cursor) {
        fragment.appendChild(
          document.createTextNode(text.slice(cursor, span.from))
        )
      }
      const el = document.createElement("span")
      el.className = span.displayMode
        ? "nuspace-math-block"
        : "nuspace-math-inline"
      el.setAttribute("data-math-rendered", "true")
      el.innerHTML = renderMathToHtml(span.latex, span.displayMode)
      fragment.appendChild(el)
      cursor = span.to
    }

    if (cursor < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(cursor)))
    }

    node.parentNode?.replaceChild(fragment, node)
  }
}

function enhanceHeadingIds(root: Element): void {
  const headings = root.querySelectorAll("h1, h2, h3, h4, h5, h6")
  for (const heading of headings) {
    if (heading.id) continue
    const slug = slugifyHeading(heading.textContent ?? "")
    if (slug) {
      heading.id = slug
      if (heading instanceof HTMLElement) {
        heading.style.scrollMarginTop ||= "24px"
      }
    }
  }
}

function enhanceStaticRichTextDom(container: HTMLElement): void {
  // Never mutate TipTap's live ProseMirror DOM; MathematicsExtension owns editor mode.
  if (container.querySelector(".ProseMirror")) {
    return
  }
  const richTextRoot = container.querySelector(".rich-text") ?? container
  enhanceHeadingIds(richTextRoot)
  enhanceTipTapMathNodes(richTextRoot)
  enhanceTextNodeMathFallback(richTextRoot)
}

export function RichTextView({
  className,
  style,
  children,
}: {
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined

    let applying = false
    const run = () => {
      if (applying) return
      applying = true
      observer.disconnect()
      try {
        enhanceStaticRichTextDom(container)
      } finally {
        observer.observe(container, {
          childList: true,
          subtree: true,
          characterData: true,
        })
        applying = false
      }
    }

    const observer = new MutationObserver(() => {
      run()
    })

    run()

    return () => {
      observer.disconnect()
    }
  }, [])

  return (
    <div ref={containerRef} className={className} style={style}>
      {children}
    </div>
  )
}
