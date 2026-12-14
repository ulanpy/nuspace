import { useEffect, useState } from "react"
import { Link } from "@tanstack/react-router"

import type { CourseInfoSearch } from "@/routes/_app/courses/stats"
import { qk } from "@/api/query-keys"
import {
  SearchFilter,
  SortSelect,
  type SortOption,
} from "@/components/shared/list-filters"
import { CardGrid, CardGridSkeleton } from "@/components/shared/page/card-grid"
import { EmptyState } from "@/components/shared/query/boundary"
import { InfiniteList } from "@/components/shared/query/infinite-list"
import { Card } from "@/components/ui/card"
import { useDebounced } from "@/hooks/use-debounced"
import { useInfiniteList } from "@/hooks/use-infinite-list"
import { fetchCourseInfoPage, type CourseInfoSummary } from "@/lib/courses"
import { normalizeKeyword } from "@/lib/courses/grades"
import { shortCourseDescription } from "@/lib/courses/syllabus"

const SORT_OPTIONS: SortOption<"code" | "title">[] = [
  { value: "code", label: "Course code" },
  { value: "title", label: "Title A–Z" },
]

function CourseCard({
  course,
  search,
}: {
  course: CourseInfoSummary
  search: CourseInfoSearch
}) {
  const summary =
    course.prerequisites || shortCourseDescription(course.description)
  const showCode = course.title !== course.code
  const hasCredits = Number.isFinite(course.credits)
  return (
    <Card className="h-34 gap-0 rounded-panel p-0">
      <Link
        to="/courses/stats"
        search={{ ...search, course: course.code }}
        className="group/course flex h-full flex-col gap-1 rounded-panel px-3.5 py-3 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <div className="flex h-4 items-baseline justify-between gap-2 text-caption text-muted-foreground">
          {showCode ? <span className="truncate">{course.code}</span> : null}
          {hasCredits ? (
            <span className="ml-auto shrink-0 tabular-nums">
              {course.credits} ECTS
            </span>
          ) : null}
        </div>
        <h2 className="line-clamp-2 text-title text-wrap wrap-break-word group-hover/course:text-primary group-focus-visible/course:text-primary">
          {course.title}
        </h2>
        <p
          lang="en"
          className="mt-auto line-clamp-2 min-h-8 text-caption text-muted-foreground"
        >
          {course.matched_instructor
            ? `Taught by ${course.matched_instructor}`
            : (summary ?? "")}
        </p>
      </Link>
    </Card>
  )
}

export function CourseDirectoryScreen({
  search,
  onSearchChange,
}: {
  search: CourseInfoSearch
  onSearchChange: (
    updater: (previous: CourseInfoSearch) => CourseInfoSearch,
    replace?: boolean
  ) => void
}) {
  const { keyword: urlKeyword } = search
  const sort = search.sort ?? "code"
  const keyword = normalizeKeyword(urlKeyword ?? "")
  const [draft, setDraft] = useState(urlKeyword ?? "")
  const [seenKeyword, setSeenKeyword] = useState(urlKeyword)
  const normalized = normalizeKeyword(draft)
  const settled = useDebounced(normalized, 180)

  if (seenKeyword !== urlKeyword) {
    setSeenKeyword(urlKeyword)
    if (settled !== keyword) setDraft(urlKeyword ?? "")
  }

  useEffect(() => {
    if (settled !== normalized || settled === keyword) return
    onSearchChange((previous) => ({ ...previous, keyword: settled }), true)
  }, [keyword, normalized, onSearchChange, settled])

  const list = useInfiniteList({
    queryKey: qk.courses.infoCatalog({ keyword, sort }),
    size: 18,
    fetchPage: ({ page, size }) =>
      fetchCourseInfoPage({ page, size, keyword, sort }),
  })

  return (
    <section aria-label="Course catalog" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchFilter
          value={draft}
          label="Search courses"
          placeholder="Search by course or instructor"
          className="w-full sm:max-w-sm"
          onChange={setDraft}
        />
        <SortSelect
          value={sort}
          options={SORT_OPTIONS}
          onChange={(next) =>
            onSearchChange(
              (previous) => ({
                ...previous,
                sort: next === "code" ? undefined : next,
              }),
              true
            )
          }
        />
      </div>
      <InfiniteList
        items={list.items}
        getKey={(course) => course.id}
        renderItem={(course) => <CourseCard course={course} search={search} />}
        pending={<CardGridSkeleton count={6} />}
        isPending={list.isPending}
        isError={list.isError}
        error={list.error}
        refetch={() => void list.refetch()}
        hasNextPage={list.hasNextPage}
        isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={() => void list.fetchNextPage()}
        empty={
          <EmptyState
            title={keyword ? "No matching courses" : "No courses yet"}
            description={
              keyword
                ? `No courses match “${keyword}”. Try a course code, title, or instructor name.`
                : undefined
            }
          />
        }
      >
        {(cards) => <CardGrid>{cards}</CardGrid>}
      </InfiniteList>
    </section>
  )
}
