import { useQuery } from "@tanstack/react-query"
import {
  CalendarIcon,
  FileTextIcon,
  GraduationCapIcon,
  SparklesIcon,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { useId, useState } from "react"
import ReactMarkdown, {
  defaultUrlTransform,
  type Components,
} from "react-markdown"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  overviewParts,
  overviewPreview,
  overviewQueryOptions,
  type SearchKind,
  type SearchOverview,
  type SearchResult,
} from "@/lib/search"
import { sessionQueryOptions } from "@/lib/user"

const DISCLAIMER =
  "AI-generated from NU sources. It can be wrong — open the citations to check."

const KIND_ICON: Partial<Record<SearchKind, LucideIcon>> = {
  page: FileTextIcon,
  event: CalendarIcon,
  course: GraduationCapIcon,
}

const MARKDOWN_COMPONENTS: Components = {
  a: ({ children, href }) =>
    href ? (
      <a href={href} className="text-primary hover:underline">
        {children}
      </a>
    ) : (
      <>{children}</>
    ),
}

function Frame({
  busy,
  children,
}: {
  busy?: boolean
  children: React.ReactNode
}) {
  return (
    <section
      aria-busy={busy}
      aria-label="AI Overview"
      className="mt-2 mb-6 overflow-hidden rounded-lg border bg-muted"
    >
      <div className="flex items-center px-4 pt-3.5">
        <SparklesIcon aria-hidden className="size-4 text-primary" />
        <span className="ml-2 text-sm font-medium text-foreground">
          AI Overview
        </span>
      </div>
      {children}
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        {DISCLAIMER}
      </p>
    </section>
  )
}

function Pending() {
  return (
    <Frame busy>
      <div className="space-y-2.5 px-4 py-3" aria-hidden>
        <Skeleton className="h-3.5 w-full bg-foreground/12 motion-reduce:animate-none" />
        <Skeleton className="h-3.5 w-11/12 bg-foreground/12 motion-reduce:animate-none" />
        <Skeleton className="h-3.5 w-3/4 bg-foreground/12 motion-reduce:animate-none" />
      </div>
    </Frame>
  )
}

function Answered({
  answer,
  sources,
  results,
}: {
  answer: string
  sources: SearchOverview["sources"]
  results: readonly SearchResult[]
}) {
  const [expanded, setExpanded] = useState(false)
  const answerId = useId()
  const preview = overviewPreview(answer)
  const canExpand = preview !== answer
  const byId = new Map(results.map((source) => [source.id, source]))
  const byNumber = new Map(sources?.map((source) => [source.n, source]))
  const markdown = overviewParts(expanded ? answer : preview)
    .map((part) =>
      "text" in part
        ? part.text
        : `[\\[${part.cite}\\]](#overview-source-${part.cite})`
    )
    .join("")
  return (
    <Frame>
      <div
        id={answerId}
        className="space-y-2 px-4 py-3 text-sm/relaxed text-pretty wrap-break-word text-foreground [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:whitespace-pre-line [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5"
      >
        <ReactMarkdown
          allowedElements={["a", "br", "em", "li", "ol", "p", "strong", "ul"]}
          skipHtml
          unwrapDisallowed
          components={MARKDOWN_COMPONENTS}
          urlTransform={(url) => {
            const citation = /^#overview-source-(\d+)$/.exec(url)
            const cited = citation && byNumber.get(Number(citation[1]))
            if (!cited) return ""
            return byId.has(cited.id) && !cited.id.startsWith("course_info:")
              ? `#source-${cited.id}`
              : defaultUrlTransform(cited.url)
          }}
        >
          {markdown}
        </ReactMarkdown>
      </div>
      {canExpand && (
        <div className="px-4 pb-3">
          <Button
            variant="outline"
            size="sm"
            aria-controls={answerId}
            aria-expanded={expanded}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? "Show less" : "Show more"}
          </Button>
        </div>
      )}
      {sources?.length ? (
        <div className="flex gap-3 overflow-x-auto px-4 pb-3">
          {sources.map((cited) => {
            const source = byId.get(cited.id)
            const Icon = source ? KIND_ICON[source.kind] : undefined
            const href =
              !source || source.kind === "course"
                ? cited.url
                : `#source-${cited.id}`
            return (
              <a key={cited.n} href={href} className="w-36 shrink-0">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-background">
                    {Icon ? <Icon aria-hidden className="size-2.5" /> : null}
                  </span>
                  <span className="truncate">{source?.host ?? cited.url}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm/snug text-foreground">
                  {cited.title}
                </p>
              </a>
            )
          })}
        </div>
      ) : null}
    </Frame>
  )
}

/**
 * The AI Overview above the results, for a signed-in viewer only. The results
 * render first and this fills in after: pending while the model answers, then
 * the answer, or nothing at all on an abstention, a failure or a guest.
 */
export function Overview({
  q,
  seed,
  results,
  fallback = null,
}: {
  q: string
  seed?: string
  results: readonly SearchResult[]
  fallback?: React.ReactNode
}) {
  const session = useQuery(sessionQueryOptions)
  const viewerSub = session.data?.user.sub
  const overview = useQuery(overviewQueryOptions({ q, viewerSub, seed }))

  if (viewerSub === undefined || overview.isError) return fallback
  if (overview.isPending) return <Pending />
  if (!overview.data?.answer) return fallback
  return (
    <Answered
      key={overview.data.answer}
      answer={overview.data.answer}
      sources={overview.data.sources}
      results={results}
    />
  )
}
