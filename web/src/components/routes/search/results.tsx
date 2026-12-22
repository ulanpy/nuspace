import { useMemo } from "react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Link, useNavigate } from "@tanstack/react-router"
import { ArrowUpRightIcon, ChevronDownIcon } from "lucide-react"

import {
  EmptyState,
  QueryError,
  SkeletonLines,
} from "@/components/shared/query/boundary"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { destinationFor, destinations, type Destination } from "@/lib/hosts"
import {
  KIND_LABELS,
  SEARCH_KINDS,
  countLine,
  dedupeResults,
  emptySuggestion,
  isSearchFilter,
  searchResultsQueryOptions,
  type SearchFilter,
  type SearchResponse,
} from "@/lib/search"

import { findStudentTools } from "@/lib/student-tools"
import { sessionQueryOptions } from "@/lib/user"

import { Overview, OverviewSignIn } from "./overview"
import { SourceCard } from "./source-card"

const ALL = "all"

/**
 * The kind chips: All, then one per kind with its estimated count. The counts
 * come from the first page and do not change with the chip picked, so a chip
 * says what picking it would find.
 */
function KindChips({
  q,
  kind,
  counts,
}: {
  q: string
  kind: SearchFilter | undefined
  counts: SearchResponse["counts"] | undefined
}) {
  const navigate = useNavigate()

  return (
    <div className="-mx-1 overflow-x-auto border-b px-1 pb-2">
      <ToggleGroup
        value={[kind ?? ALL]}
        onValueChange={(next) => {
          const picked: unknown = next[0]
          if (picked !== ALL && !isSearchFilter(picked)) return
          void navigate({
            to: "/",
            search: { q, kind: picked === ALL ? undefined : picked },
          })
        }}
        className="w-fit"
      >
        <ToggleGroupItem value={ALL} className="h-8 rounded-full px-3">
          All
        </ToggleGroupItem>
        {SEARCH_KINDS.map((each) => {
          const count = counts?.[each]
          return (
            <ToggleGroupItem
              key={each}
              value={each}
              className="h-8 rounded-full px-3"
            >
              {KIND_LABELS[each]}
              {count ? (
                <span
                  className="text-muted-foreground"
                  aria-label={`about ${count.toLocaleString("en-US")}`}
                >
                  {count.toLocaleString("en-US")}
                </span>
              ) : null}
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>
    </div>
  )
}

/** The index is down: say so, and list the six hosts so the visitor can go on. */
function SearchUnavailable({
  error,
  onRetry,
}: {
  error: unknown
  onRetry: () => void
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <QueryError error={error} onRetry={onRetry} />
      <EmptyState
        title="The rest of Nuspace"
        action={
          <ul className="space-y-1 text-body">
            {destinations(window.location.hostname).map((destination) => (
              <li key={destination.key}>
                <a href={destination.href} className="hover:underline">
                  {destination.host}
                </a>
              </li>
            ))}
          </ul>
        }
      />
    </div>
  )
}

/**
 * The host a one-word search like "pages" or "calendar" names, above the
 * results: Google's site link. The results still follow, since "courses" is
 * also a word in course titles.
 */
function DestinationCard({ destination }: { destination: Destination }) {
  return (
    <a
      href={destination.href}
      className="group flex items-center justify-between gap-3 rounded-lg border px-4 py-3 hover:bg-muted"
    >
      <span className="min-w-0">
        <span className="block text-title text-primary group-hover:underline">
          {destination.name}
        </span>
        <span className="block truncate text-meta text-muted-foreground">
          {destination.host}
        </span>
      </span>
      <ArrowUpRightIcon
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
    </a>
  )
}

function StudentToolResults({
  tools,
}: {
  tools: ReturnType<typeof findStudentTools>
}) {
  return (
    <section aria-label="Student tools" className="space-y-2">
      <div className="flex items-center justify-between text-meta">
        <h2 className="font-medium text-muted-foreground">Student tools</h2>
        <Link to="/tools" className="text-primary hover:underline">
          View all tools
        </Link>
      </div>
      <ul className="divide-y rounded-lg border">
        {tools.map(({ name, href, logo, description }) => (
          <li key={href}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-3 rounded-lg px-4 py-3 hover:bg-muted"
            >
              <img src={logo} alt="" className="size-8 shrink-0 rounded-tile" />
              <span className="flex-1">
                <span className="block text-title text-primary group-hover:underline">
                  {name}
                  <span className="sr-only"> (opens in a new tab)</span>
                </span>
                <span className="block text-meta text-muted-foreground">
                  {description}
                </span>
              </span>
              <ArrowUpRightIcon
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function NothingFound({ q, kind }: { q: string; kind?: SearchFilter }) {
  const suggestion = emptySuggestion(q, kind)
  return (
    <EmptyState
      title="No results for that term"
      description="Try a shorter term, or pick a different kind above."
      action={
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<Link to="/" search={suggestion.search} />}
        >
          {suggestion.label}
        </Button>
      }
    />
  )
}

/**
 * `nuspace.kz/?q=…`: the chips, the count, the ranked Sources and the pager.
 *
 * Paging is stateless on the server and cumulative here: "More results" fetches
 * the next ten and appends them, and `dedupeResults` drops any Source an
 * earlier page already showed, in case the ranking shifted in between.
 */
export function Results({ q, kind }: { q: string; kind?: SearchFilter }) {
  const { data: session } = useQuery(sessionQueryOptions)
  const viewerSub = session?.user.sub
  const query = useInfiniteQuery(searchResultsQueryOptions({ q, kind }))
  const first = query.data?.pages[0]
  const overviewSeed = kind ? undefined : (first?.overview_seed ?? undefined)
  const results = useMemo(
    () => dedupeResults(query.data?.pages.map((page) => page.results) ?? []),
    [query.data]
  )
  // Only on All: a kind chip asks for that kind and nothing else.
  const destination = kind
    ? undefined
    : destinationFor(q, window.location.hostname)

  const tools = kind ? [] : findStudentTools(q)
  const directCount = tools.length + (destination ? 1 : 0)

  let body
  if (query.isPending) {
    body = <SkeletonLines count={4} />
  } else if (query.isError && !query.data) {
    body = (
      <SearchUnavailable
        error={query.error}
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  } else if (results.length === 0) {
    body =
      directCount > 0 ? null : (
        <Overview
          q={q}
          seed={overviewSeed}
          viewerSub={viewerSub}
          results={results}
          fallback={<NothingFound q={q} kind={kind} />}
        />
      )
  } else {
    body = (
      <>
        <Overview
          q={q}
          seed={overviewSeed}
          viewerSub={viewerSub}
          results={results}
        />
        <ol>
          {results.map((source) => (
            <li
              key={source.id}
              id={`source-${source.id}`}
              className="scroll-mt-24"
            >
              <SourceCard source={source} />
            </li>
          ))}
        </ol>

        {query.hasNextPage ? (
          <div className="flex justify-center py-8">
            <Button
              variant="ghost"
              disabled={query.isFetchingNextPage}
              onClick={() => {
                void query.fetchNextPage()
              }}
            >
              More results
              <ChevronDownIcon data-icon="inline-end" aria-hidden />
            </Button>
          </div>
        ) : null}
      </>
    )
  }

  return (
    <div className="max-w-2xl space-y-3">
      <KindChips q={q} kind={kind} counts={first?.counts} />
      <p className="text-meta text-muted-foreground" aria-live="polite">
        {query.isError && !query.data
          ? "Search is unavailable"
          : first
            ? countLine(first.estimated_total + directCount)
            : " "}
      </p>
      {destination ? <DestinationCard destination={destination} /> : null}
      {tools.length > 0 && <StudentToolResults tools={tools} />}
      {query.isSuccess &&
        session === null &&
        (results.length > 0 || directCount === 0) && <OverviewSignIn />}
      {body}
    </div>
  )
}
