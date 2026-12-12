import {
  experimental_streamedQuery,
  infiniteQueryOptions,
  queryOptions,
} from "@tanstack/react-query"
import { format, isValid, parseISO } from "date-fns"
import { z } from "zod"

import { api, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import {
  PAGE_SIZE,
  SEARCH_KINDS,
  SUGGESTED_TERMS,
  type SearchFilter,
} from "./constants"
import type {
  SearchResponse,
  SearchOverview,
  SearchResult,
  Snippet,
  SnippetSegment,
  SourceDate,
} from "./types"

export function isSearchFilter(value: unknown): value is SearchFilter {
  return SEARCH_KINDS.some((kind) => kind === value)
}

/**
 * One query's results, a page of ten at a time.
 *
 * The pager is stateless: page two is a fresh request with `offset=10`, which
 * the backend answers by re-ranking from the top. If the corpus changed in
 * between, a result can come back on both pages — `dedupeResults` is what
 * keeps it to one.
 */
export function searchResultsQueryOptions({
  q,
  kind,
}: {
  q: string
  kind?: SearchFilter
}) {
  return infiniteQueryOptions({
    queryKey: qk.search.results({ q, kind }),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/search/results", {
          params: { query: { q, kind, offset: pageParam, limit: PAGE_SIZE } },
        })
      ),
    initialPageParam: 0,
    getNextPageParam: (last: SearchResponse) => last.next_offset ?? undefined,
    staleTime: 60_000,
  })
}

const overviewResult = z.object({
  answer: z.string().nullable(),
  sources: z
    .array(
      z.object({
        n: z.number(),
        id: z.string(),
        title: z.string(),
        url: z.string(),
      })
    )
    .optional(),
})

const overviewProgress = z.object({ title: z.string() })

type OverviewUpdate = { title: string } | { result: SearchOverview | null }

async function* readOverview(
  q: string,
  seed: string | undefined
): AsyncGenerator<OverviewUpdate> {
  const { data, response } = await api.GET("/search/overview", {
    params: { query: { q, seed } },
    headers: { Accept: "text/event-stream" },
    parseAs: "stream",
  })
  if (!response.ok || !data) return
  if (!response.headers.get("content-type")?.startsWith("text/event-stream")) {
    yield { result: overviewResult.parse(await response.json()) }
    return
  }

  const reader = data.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return
      buffer += value
      let end = buffer.indexOf("\n\n")
      while (end !== -1) {
        const event = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const [type, payload] = event.split("\n")
        if (payload?.startsWith("data: ")) {
          if (type === "event: progress") {
            yield overviewProgress.parse(JSON.parse(payload.slice(6)))
          }
          if (type === "event: result") {
            yield { result: overviewResult.parse(JSON.parse(payload.slice(6))) }
            return
          }
        }
        end = buffer.indexOf("\n\n")
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

/**
 * All result tabs share one Overview for the search text and viewer. The All
 * tab's evidence token can save the server a lookup without changing the answer
 * cache key. A failure resolves to null so the block can stay hidden.
 */
export function overviewQueryOptions({
  q,
  viewerSub,
  seed: overviewSeed,
}: {
  q: string
  viewerSub: string | undefined
  seed?: string
}) {
  const initialValue: OverviewUpdate = { result: null }
  return queryOptions({
    queryKey: qk.search.overview(q, viewerSub),
    enabled: viewerSub !== undefined,
    meta: { overviewSeed },
    queryFn: experimental_streamedQuery({
      async *streamFn({ meta }) {
        const seed =
          typeof meta?.overviewSeed === "string" ? meta.overviewSeed : undefined
        try {
          yield* readOverview(q, seed)
        } catch {
          // The search results remain available if Overview fails.
        }
      },
      initialValue,
      reducer: (_previous: OverviewUpdate, update) => update,
    }),
    staleTime: Infinity,
    retry: false,
  })
}

const overviewSentences = new Intl.Segmenter(undefined, {
  granularity: "sentence",
})

export function overviewPreview(answer: string): string {
  const sentenceEnd = Array.from(overviewSentences.segment(answer))[6]?.index
  const wordEnd = Array.from(answer.matchAll(/\S+/g))[85]?.index
  const end = Math.min(sentenceEnd ?? answer.length, wordEnd ?? answer.length)
  const citations = answer.slice(end).match(/^(?:\s*\[\d+\])+/)?.[0] ?? ""
  const previewEnd = end + citations.length
  return previewEnd < answer.length && answer.slice(previewEnd).trim()
    ? `${answer.slice(0, previewEnd).trimEnd()}…`
    : answer
}

/** An answer as runs of text and `[n]` citations. */
export function overviewParts(
  answer: string
): ({ text: string } | { cite: number })[] {
  return answer
    .split(/(\[\d+\])/)
    .filter(Boolean)
    .map((part) => {
      const cite = /^\[(\d+)\]$/.exec(part)
      return cite ? { cite: Number(cite[1]) } : { text: part }
    })
}

/**
 * The results of every page fetched so far, each Source once, where it was
 * first shown. A result's `id` is unique across kinds (`page:12`, `event:12`).
 */
export function dedupeResults(
  pages: readonly (readonly SearchResult[])[]
): SearchResult[] {
  const seen = new Set<string>()
  const results: SearchResult[] = []
  for (const page of pages) {
    for (const result of page) {
      if (seen.has(result.id)) continue
      seen.add(result.id)
      results.push(result)
    }
  }
  return results
}

/**
 * A snippet as runs of plain and matched text. The backend sends match offsets
 * in UTF-16 code units, which is what a JavaScript string is indexed in, so
 * they slice the text as they are. A match that overlaps the one before it or
 * runs past the text is dropped rather than trusted.
 */
export function snippetSegments(snippet: Snippet): SnippetSegment[] {
  const { text } = snippet
  const segments: SnippetSegment[] = []
  let position = 0
  const matches = [...(snippet.matches ?? [])].sort((a, b) => a.start - b.start)
  for (const { start, length } of matches) {
    const end = start + length
    if (length <= 0 || start < position || end > text.length) continue
    if (start > position) {
      segments.push({ text: text.slice(position, start), match: false })
    }
    segments.push({ text: text.slice(start, end), match: true })
    position = end
  }
  if (position < text.length) {
    segments.push({ text: text.slice(position), match: false })
  }
  return segments
}

/** Every count is an estimate, so it always reads "About N". */
export function countLine(total: number): string {
  if (total === 0) return "No results"
  return `About ${total.toLocaleString("en-US")} ${total === 1 ? "result" : "results"} · ranked by relevance`
}

const DATE_PREFIX: Record<SourceDate["role"], string> = {
  updated: "Updated ",
  starts: "",
  deadline: "Deadline ",
  posted: "",
}

/** "Updated 11 Oct 2026", "Deadline 14 Nov 2026", or an event's "22 Oct 2026". */
export function sourceDateLabel(date: SourceDate | null | undefined): string {
  if (!date) return ""
  // A bare `2026-11-14` parses as that local calendar day, not UTC midnight.
  const parsed = parseISO(date.value)
  if (!isValid(parsed)) return ""
  return `${DATE_PREFIX[date.role]}${format(parsed, "d MMM yyyy")}`
}

/**
 * What the empty state offers instead: every kind if a kind was picked, else
 * the query without its last word, else a suggested term.
 */
export function emptySuggestion(q: string, kind: SearchFilter | undefined) {
  const query = q.trim()
  if (kind) {
    return {
      label: `Search every kind for “${query}”`,
      search: { q: query },
    }
  }
  const words = query.split(/\s+/)
  if (words.length > 1) {
    const shorter = words.slice(0, -1).join(" ")
    return { label: `Search “${shorter}” instead`, search: { q: shorter } }
  }
  const term =
    SUGGESTED_TERMS.find(
      (each) => each.toLowerCase() !== query.toLowerCase()
    ) ?? SUGGESTED_TERMS[0]
  return { label: `Search “${term}” instead`, search: { q: term } }
}
