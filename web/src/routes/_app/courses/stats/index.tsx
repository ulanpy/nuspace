import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"
import { z } from "zod"

import { CoursesPage } from "@/components/layouts/courses"

import { StatisticsScreen } from "@/components/routes/courses/stats"
import { CourseInfoScreen } from "@/components/routes/courses/stats/course-info"

const statisticsSearchSchema = z.object({
  /**
   * What to search for: a course code, a title or an instructor. The bot links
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
})

export type StatisticsSearch = z.infer<typeof statisticsSearchSchema>

export const Route = createFileRoute("/_app/courses/stats/")({
  validateSearch: statisticsSearchSchema,
  component: StatisticsRoute,
})

function StatisticsRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const onSearchChange = useCallback(
    (
      updater: (previous: StatisticsSearch) => StatisticsSearch,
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
    <CoursesPage>
      {search.course ? (
        <CourseInfoScreen
          key={JSON.stringify([
            search.course,
            search.term,
            search.faculty,
            search.section,
          ])}
          code={search.course}
          term={search.term}
          faculty={search.faculty}
          section={search.section}
          syllabusSection={search.syllabusSection}
        />
      ) : (
        <StatisticsScreen search={search} onSearchChange={onSearchChange} />
      )}
    </CoursesPage>
  )
}
