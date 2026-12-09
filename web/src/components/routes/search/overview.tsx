import { useQuery } from "@tanstack/react-query"
import {
  CalendarIcon,
  FileTextIcon,
  GraduationCapIcon,
  SparklesIcon,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { useId, useState } from "react"

import { Button } from "@/components/ui/button"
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
      <div className="space-y-2 px-4 py-3" aria-hidden>
        <div className="h-3.5 w-full rounded bg-secondary" />
        <div className="h-3.5 w-11/12 rounded bg-secondary" />
        <div className="h-3.5 w-3/4 rounded bg-secondary" />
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
  return (
    <Frame>
      <p
        id={answerId}
        className="px-4 py-3 text-sm leading-relaxed text-pretty whitespace-pre-line text-foreground"
      >
        {overviewParts(expanded ? answer : preview).map((part, index) => {
          if ("text" in part) return <span key={index}>{part.text}</span>
          const cited = byNumber.get(part.cite)
          if (!cited) return <span key={index}>[{part.cite}]</span>
          return (
            <a
              key={index}
              href={
                byId.has(cited.id) && !cited.id.startsWith("course_info:")
                  ? `#source-${cited.id}`
                  : cited.url
              }
              className="text-primary hover:underline"
            >
              [{part.cite}]
            </a>
          )
        })}
      </p>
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
                <p className="mt-1 line-clamp-2 text-sm leading-snug text-foreground">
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
  kind,
  seed,
  results,
  fallback = null,
}: {
  q: string
  kind?: SearchKind
  seed?: string
  results: readonly SearchResult[]
  fallback?: React.ReactNode
}) {
  const session = useQuery(sessionQueryOptions)
  const signedIn = Boolean(session.data)
  const overview = useQuery({
    ...overviewQueryOptions({ q, kind, seed }),
    enabled: signedIn,
  })

  if (!signedIn || overview.isError) return fallback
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
