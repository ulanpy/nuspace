import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"
import { z } from "zod"

import { CourseSignIn } from "@/components/routes/courses/components/course-prompt"
import { ScheduleFreshness } from "@/components/routes/courses/planner/components/schedule-freshness"
import { useSession } from "@/hooks/use-session"
import { Page } from "@/components/shared/page"

import { ScheduleBuilderScreen } from "@/components/routes/courses/planner"

const scheduleSearchSchema = z.object({
  /**
   * The registrar term, e.g. `825`. In the URL so a planned schedule is
   * linkable and survives a reload — the old tab kept it in component state,
   * which meant refreshing quietly dropped you back to the default term.
   */
  term: z.string().optional(),
  /**
   * Which saved plan is open. In the URL for the same reason `term` is: a plan
   * someone has arranged is worth linking to, and a reload otherwise drops
   * them onto whichever plan happens to be first.
   *
   * Coerced, because the router JSON-encodes search values — a hand-written
   * `?plan=3` arrives as a number, and a bare `z.number()` would reject the
   * string form the router itself produces.
   */
  plan: z.coerce.number().optional(),
  /** The planner course whose section controls are open. */
  course: z.coerce.number().optional(),
})

export type ScheduleSearch = z.infer<typeof scheduleSearchSchema>

export const Route = createFileRoute("/_app/courses/planner/")({
  validateSearch: scheduleSearchSchema,
  staticData: {
    shell: {
      collapseRail: true,
    },
  },
  component: ScheduleBuilderRoute,
})

function ScheduleBuilderRoute() {
  const session = useSession()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const onSearchChange = useCallback(
    (updater: (previous: ScheduleSearch) => ScheduleSearch) => {
      void navigate({
        search: updater,
        resetScroll: false,
      })
    },
    [navigate]
  )

  return (
    <Page
      title="Schedule builder"
      description={
        session ? <ScheduleFreshness requestedTerm={search.term} /> : undefined
      }
      width="full"
    >
      {session ? (
        <ScheduleBuilderScreen
          search={search}
          onSearchChange={onSearchChange}
        />
      ) : (
        <CourseSignIn section="planner" />
      )}
    </Page>
  )
}
