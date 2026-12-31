import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"
import { z } from "zod"

import { MyCoursesScreen } from "@/components/routes/courses"

const myCoursesSearchSchema = z.object({
  /**
   * The registrar term being viewed, e.g. `825`. Kept in the URL so a term's
   * courses stay linkable; without it My Courses opens on the latest synced
   * term.
   */
  term: z.string().optional(),
  course: z.coerce.number().optional(),
})

export type MyCoursesSearch = z.infer<typeof myCoursesSearchSchema>

export const Route = createFileRoute("/_app/courses/")({
  validateSearch: myCoursesSearchSchema,
  component: MyCoursesRoute,
})

function MyCoursesRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const onCourseSelect = useCallback(
    (courseId: number) => {
      void navigate({
        search: (previous) => ({ ...previous, course: courseId }),
      })
    },
    [navigate]
  )

  const onTermSelect = useCallback(
    (term: string) => {
      void navigate({
        search: (previous) => ({ ...previous, term, course: undefined }),
      })
    },
    [navigate]
  )

  return (
    <MyCoursesScreen
      search={search}
      onCourseSelect={onCourseSelect}
      onTermSelect={onTermSelect}
    />
  )
}
