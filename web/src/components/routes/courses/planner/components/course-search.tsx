import { useState } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { CourseLinks } from "@/components/routes/courses/planner/components/course-links"

import {
  courseSearchQueryOptions,
  useAddPlannerCourse,
} from "@/lib/courses/planner"
import {
  normalizeCourseQuery,
  normalizeTitle,
} from "@/lib/courses/planner/schedule"
import type { PlannerSearchResult } from "@/lib/courses/planner"
import { formatTerm } from "@/lib/courses"

interface CourseSearchProps {
  term: string
  termLabel: string
  /** Codes already in the planner, so they can be shown as added. */
  addedCodes: ReadonlySet<string>
  /** Which saved plan the course is added to. */
  scheduleId: number | null
  onOpenSyllabus: (code: string) => void
  onAdded: (id: number) => void
}

export function CourseSearch({
  term,
  termLabel,
  addedCodes,
  scheduleId,
  onOpenSyllabus,
  onAdded,
}: CourseSearchProps) {
  const [input, setInput] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const addCourse = useAddPlannerCourse({ scheduleId })

  // Normalizing before it reaches the query key means a Cyrillic-layout search
  // and its Latin equivalent share one cache entry instead of two.
  const query = useInfiniteQuery(
    courseSearchQueryOptions(term, normalizeCourseQuery(input))
  )
  const showResults = searchOpen && normalizeCourseQuery(input).length > 0

  const results: PlannerSearchResult[] =
    query.data?.pages.flatMap((page) => page.items) ?? []

  return (
    <div
      className="relative mt-3 min-w-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setSearchOpen(false)
      }}
    >
      <label htmlFor="course-search" className="sr-only">
        Search courses
      </label>
      <Input
        id="course-search"
        value={input}
        onChange={(event) => {
          setInput(event.target.value)
          setSearchOpen(true)
        }}
        onFocus={() => {
          setSearchOpen(true)
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setSearchOpen(false)
        }}
        placeholder="Search by code, such as MATH 161"
        autoComplete="off"
      />

      {addCourse.isError && (
        <p role="alert" className="mt-2 text-body text-destructive">
          Couldn't add this course. Try again.
        </p>
      )}
      {showResults && query.isError && (
        <p className="text-body text-destructive">
          Couldn't search courses. Try again.
        </p>
      )}

      {showResults && query.isSuccess && results.length === 0 && (
        <p className="text-meta text-muted-foreground">
          No courses match that code in {formatTerm(termLabel)}.
        </p>
      )}

      {showResults && results.length > 0 && (
        <ul
          className="absolute inset-x-0 top-full z-20 mt-2 max-h-96 min-w-0 divide-y divide-border overflow-x-hidden overflow-y-auto rounded-panel border border-border bg-card shadow-lg"
          onScroll={(event) => {
            const list = event.currentTarget
            if (
              list.scrollHeight - list.scrollTop - list.clientHeight < 100 &&
              query.hasNextPage &&
              !query.isFetchingNextPage &&
              !query.isFetchNextPageError
            )
              void query.fetchNextPage()
          }}
        >
          {results.map((result) => {
            const isAdded = addedCodes.has(result.course_code)
            const meta = [
              result.school,
              result.level,
              result.credits ? `${result.credits} cr` : null,
            ].filter(Boolean)

            return (
              <li key={result.course_code} className="p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-title">{result.course_code}</p>
                    <p className="text-caption wrap-break-word text-muted-foreground">
                      {normalizeTitle(result.title)}
                    </p>
                    {meta.length > 0 && (
                      <p className="text-caption text-muted-foreground">
                        {meta.join(" · ")}
                      </p>
                    )}
                    <CourseLinks
                      course={result}
                      onOpenSyllabus={onOpenSyllabus}
                    />
                  </div>

                  <Button
                    size="sm"
                    variant={isAdded ? "secondary" : "default"}
                    className="shrink-0 self-start"
                    disabled={isAdded || addCourse.isPending}
                    onClick={() => {
                      addCourse.mutate(
                        {
                          course_code: result.course_code,
                          term_value: term,
                          term_label: termLabel,
                          level: result.level,
                        },
                        {
                          onSuccess: (course) => {
                            setInput("")
                            setSearchOpen(false)
                            onAdded(course.id)
                          },
                        }
                      )
                    }}
                  >
                    {isAdded ? (
                      "Added"
                    ) : (
                      <>
                        <Plus aria-hidden /> Add
                      </>
                    )}
                  </Button>
                </div>
              </li>
            )
          })}
          {query.hasNextPage && (
            <li className="p-3 text-center">
              <Button
                variant="ghost"
                size="sm"
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {query.isFetchingNextPage
                  ? "Loading…"
                  : query.isFetchNextPageError
                    ? "Retry loading"
                    : "Load more"}
              </Button>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
