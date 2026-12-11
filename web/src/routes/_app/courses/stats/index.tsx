import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"
import { z } from "zod"

import { CoursesPage } from "@/components/layouts/courses"

import { CourseDirectoryScreen } from "@/components/routes/courses/stats"
import { CourseInfoScreen } from "@/components/routes/courses/stats/course-info"

const courseInfoSearchSchema = z.object({
  /**
   * Search by course code or title. The bot links
   * here as `/stats?keyword=MATH%20161`, so this name is a contract with
   * `backend/modules/bot/services/grades.py`.
   *
   * Coerced because the router JSON-encodes search values: `?keyword=161`
   * parses as the number 161, which a bare `z.string()` would reject.
   */
  keyword: z.union([z.string(), z.number()]).transform(String).optional(),
  /** A term code like `FA2025`; absent means every term. */
  term: z.string().optional(),
  course: z.string().trim().min(1).optional(),
  faculty: z.string().optional(),
  section: z.union([z.string(), z.number()]).transform(String).optional(),
  syllabusSection: z.string().optional(),
  /** Catalog order; absent means course code. */
  sort: z.enum(["code", "title"]).optional(),
})

export type CourseInfoSearch = z.infer<typeof courseInfoSearchSchema>

export const Route = createFileRoute("/_app/courses/stats/")({
  validateSearch: courseInfoSearchSchema,
  component: CourseInfoRoute,
})

function CourseInfoRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const onSearchChange = useCallback(
    (
      updater: (previous: CourseInfoSearch) => CourseInfoSearch,
      replace = false
    ) => {
      void navigate({
        search: updater,
        replace,
        resetScroll: !replace,
      })
    },
    [navigate]
  )

  return (
    <CoursesPage heading={!search.course}>
      {search.course ? (
        <CourseInfoScreen
          key={JSON.stringify([
            search.course,
            search.syllabusSection,
          ])}
          code={search.course}
          keyword={search.keyword}
          term={search.term}
          faculty={search.faculty}
          section={search.section}
          syllabusSection={search.syllabusSection}
          onFilterChange={(key, value) =>
            onSearchChange(
              (previous) => ({ ...previous, [key]: value || undefined }),
              true
            )
          }
        />
      ) : (
        <CourseDirectoryScreen
          search={search}
          onSearchChange={onSearchChange}
        />
      )}
    </CoursesPage>
  )
}
