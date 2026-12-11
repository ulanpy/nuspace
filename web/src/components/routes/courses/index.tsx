import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CalendarDaysIcon, LifeBuoyIcon, RefreshCcw } from "lucide-react"

import type { MyCoursesSearch } from "@/routes/_app/courses"
import { registeredCoursesQueryOptions, selectedCourseId } from "@/lib/courses"
import { summarizeGpa, toggleExcluded } from "@/lib/courses/gpa"
import { AssignmentEditor } from "@/components/routes/courses/components/assignment-editor"
import { useAssignmentEditor } from "@/components/routes/courses/components/use-assignment-editor"
import { CourseDetail } from "@/components/routes/courses/components/course-detail"
import { CourseList } from "@/components/routes/courses/components/course-list"
import { CourseSummary } from "@/components/routes/courses/components/course-summary"
import { GpaSummaryCard } from "@/components/routes/courses/components/gpa-summary"
import { RegistrarSync } from "@/components/routes/courses/components/registrar-sync"
import { RegisteredScheduleDialog } from "@/components/routes/courses/components/registered-schedule-dialog"
import { CoursePrompt, CourseSignIn } from "./components/course-prompt"
import { useSession } from "@/hooks/use-session"
import { ExternalLink } from "@/components/shared/external-link"
import { SUPPORT_TELEGRAM } from "@/components/shared/support"
import { QueryBoundary } from "@/components/shared/query/boundary"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/**
 * My Courses: the GPA across the top, then three columns at `xl` (courses,
 * the selected course's assignments, its summary) that stack below it. The
 * assignments come first when stacked, because they are what you came for.
 */
export function MyCoursesScreen({
  search,
  onCourseSelect,
}: {
  search: MyCoursesSearch
  onCourseSelect: (courseId: number) => void
}) {
  const { course: requestedCourseId } = search
  const session = useSession()
  const query = useQuery({
    ...registeredCoursesQueryOptions(),
    enabled: session !== null,
  })
  const [isSyncOpen, setIsSyncOpen] = useState(false)
  const [isScheduleOpen, setIsScheduleOpen] = useState(false)
  // Per visit, on purpose: excluding a course is a what-if on the summary and
  // is neither sent to the API nor kept for next time.
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<number>>(
    () => new Set()
  )
  const editor = useAssignmentEditor()
  const addAssignment = () => editor.setEditing("new")

  if (!session) return <CourseSignIn section="courses" />

  return (
    <QueryBoundary
      query={query}
      isEmpty={(courses) => courses.length === 0}
      // With no courses there is nothing else to do on this screen, so the
      // sync form is the page rather than something to go looking for.
      empty={
        <CoursePrompt
          title="Your course list is empty"
          description="Sync your schedule to add registered courses."
        >
          <div className="mt-2 w-full max-w-md text-left">
            <RegistrarSync />
          </div>
        </CoursePrompt>
      }
    >
      {(courses) => {
        const activeCourseId = selectedCourseId(courses, requestedCourseId)
        const activeCourse =
          courses.find((course) => course.id === activeCourseId) ?? null

        return (
          <div className="space-y-6">
            <GpaSummaryCard summary={summarizeGpa(courses, excludedIds)} />

            <div className="grid items-start gap-4 xl:grid-cols-[260px_minmax(0,1fr)_300px]">
              <section
                aria-label="Registered courses"
                className="order-2 min-w-0 xl:sticky xl:top-18 xl:order-1"
              >
                <CourseList
                  courses={courses}
                  selectedId={activeCourseId}
                  excludedIds={excludedIds}
                  onSelect={onCourseSelect}
                  footer={
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label="Sync with the registrar"
                        onClick={() => {
                          setIsSyncOpen(true)
                        }}
                      >
                        <RefreshCcw aria-hidden />
                        Sync
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label="Open weekly timetable and calendar export"
                        onClick={() => {
                          setIsScheduleOpen(true)
                        }}
                      >
                        <CalendarDaysIcon aria-hidden />
                        Calendar
                      </Button>
                    </div>
                  }
                />
              </section>

              {activeCourse ? (
                <section
                  aria-label={`${activeCourse.course.course_code} assignments`}
                  className="order-1 min-w-0 xl:order-2"
                >
                  <CourseDetail
                    key={activeCourse.id}
                    registered={activeCourse}
                    onAdd={addAssignment}
                    onEdit={editor.setEditing}
                    onDelete={editor.setDeleting}
                  />
                </section>
              ) : null}

              <aside className="order-3 min-w-0 space-y-4 xl:sticky xl:top-18">
                {activeCourse ? (
                  <CourseSummary
                    registered={activeCourse}
                    isExcluded={excludedIds.has(activeCourse.id)}
                    onToggleExcluded={() => {
                      setExcludedIds((previous) =>
                        toggleExcluded(previous, activeCourse.id)
                      )
                    }}
                    onAdd={addAssignment}
                  />
                ) : null}

                <Card
                  size="sm"
                  className="gap-2 rounded-md border border-border p-4 ring-0"
                >
                  <div className="flex items-center gap-2">
                    <LifeBuoyIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden
                    />
                    <h2 className="text-meta font-medium">Need help?</h2>
                  </div>
                  <ExternalLink
                    href={SUPPORT_TELEGRAM.href}
                    className="gap-1 text-meta text-muted-foreground hover:underline"
                  >
                    Contact support
                  </ExternalLink>
                </Card>
              </aside>
            </div>

            {activeCourse ? (
              <AssignmentEditor registered={activeCourse} state={editor} />
            ) : null}

            <Dialog open={isSyncOpen} onOpenChange={setIsSyncOpen}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Sync with the registrar</DialogTitle>
                  <DialogDescription>
                    Import your courses and weekly schedule for the selected
                    semester.
                  </DialogDescription>
                </DialogHeader>
                <RegistrarSync />
              </DialogContent>
            </Dialog>

            <RegisteredScheduleDialog
              open={isScheduleOpen}
              onOpenChange={setIsScheduleOpen}
            />
          </div>
        )
      }}
    </QueryBoundary>
  )
}
