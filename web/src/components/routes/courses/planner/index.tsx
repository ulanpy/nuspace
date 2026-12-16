import { CourseSignIn } from "../components/course-prompt"
import { ApiError } from "@/api/client"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  ChevronDownIcon,
  ClipboardCopyIcon,
  CropIcon,
  Loader2Icon,
  RotateCcwIcon,
  WandSparklesIcon,
} from "lucide-react"
import { toast } from "sonner"
import type { ReactNode } from "react"

import type { ScheduleSearch } from "@/routes/_app/courses/planner"
import { formatTerm, semestersQueryOptions } from "@/lib/courses"
import {
  plannerPlansQueryOptions,
  plannerQueryOptions,
  useAutoBuild,
  useResetPlanner,
  useRestoreSelections,
} from "@/lib/courses/planner"
import { CourseSearch } from "@/components/routes/courses/planner/components/course-search"
import { PlannerAutoRefresh } from "@/components/routes/courses/planner/components/auto-refresh"
import { PlanSwitcher } from "@/components/routes/courses/planner/components/plan-switcher"
import { SectionPicker } from "@/components/routes/courses/planner/components/section-picker"
import { ShortlistCard } from "@/components/routes/courses/planner/components/shortlist-card"
import { SyllabusDialog } from "@/components/routes/courses/planner/components/syllabus-dialog"
import {
  ScheduleAgenda,
  WeeklyGrid,
} from "@/components/routes/courses/planner/components/weekly-grid"
import {
  findClashes,
  formatScheduleShortlist,
  sectionTypeKey,
  parseCollapseEmptyEdges,
  timedEvents,
  selectionSnapshot,
  sectionDays,
} from "@/lib/courses/planner/schedule"
import { resolvePlannerLoadState } from "@/lib/courses/planner"
import type { SectionEvent } from "@/lib/courses/planner/schedule"
import type { PlannerSchedule } from "@/lib/courses/planner"
import {
  EmptyState,
  QueryError,
  SkeletonLines,
} from "@/components/shared/query/boundary"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Sheet } from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"

/** Every section the student has actually selected, as calendar events. */
function selectedEvents(planner: PlannerSchedule): SectionEvent[] {
  return planner.courses.flatMap((course) =>
    course.sections
      .filter((section) => section.is_selected)
      .map((section) => ({ course, section }))
  )
}

/**
 * The screen's two columns: an 18rem rail of finding and shortlisting courses
 * beside the schedule from `lg` up, stacked above it below.
 */
function PlannerLayout({
  aside,
  children,
}: {
  aside: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <aside className="w-full min-w-0 shrink-0 space-y-4 lg:w-72">
        {aside}
      </aside>
      <section className="min-w-0 flex-1">{children}</section>
    </div>
  )
}

function PanelCard({ children }: { children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-panel border border-border bg-card p-4">
      {children}
    </section>
  )
}

function PlannerView({
  planner,
  term,
  termLabel,
  scheduleId,
  requestedCourseId,
  onCourseSelect,
  termControl,
  planSwitcher,
}: {
  planner: PlannerSchedule
  term: string
  termLabel: string
  scheduleId: number | null
  requestedCourseId: number | undefined
  onCourseSelect: (id: number) => void
  termControl: ReactNode
  planSwitcher: ReactNode
}) {
  const [picker, setPicker] = useState<{
    courseId: number
    typeKey?: string
  } | null>(null)
  const [confirmingReset, setConfirmingReset] = useState(false)
  const [syllabusCode, setSyllabusCode] = useState<string | null>(null)
  const [notRefreshed, setNotRefreshed] = useState<string[]>([])
  const [collapseEmptyEdges, setCollapseEmptyEdges] = useState(() => {
    if (typeof window === "undefined") return false
    try {
      return parseCollapseEmptyEdges(
        window.localStorage.getItem("planner.collapseEmptyEdges")
      )
    } catch {
      return false
    }
  })
  const autoBuild = useAutoBuild({ scheduleId })
  const resetPlanner = useResetPlanner({ scheduleId })
  const restoreSelections = useRestoreSelections({ scheduleId })

  const events = selectedEvents(planner)
  const clashes = findClashes(timedEvents(events))
  const conflictPairs = new Map<
    string,
    { label: string; sectionId: number; day: string }
  >()
  const timed = timedEvents(events)
  timed.forEach((event, index) => {
    for (const other of timed.slice(index + 1)) {
      if (findClashes([event, other]).size > 0) {
        const day = sectionDays(event.section).find((item) =>
          sectionDays(other.section).includes(item)
        )
        if (!day) continue
        const ids = [event.section.id, other.section.id].sort((a, b) => a - b)
        const key = ids.join(":")
        conflictPairs.set(key, {
          label: `${event.course.course_code} ${event.section.section_code} overlaps with ${other.course.course_code} ${other.section.section_code}`,
          sectionId: event.section.id,
          day,
        })
      }
    }
  })
  const addedCodes = new Set(
    planner.courses.map((course) => course.course_code)
  )
  const activeCourse =
    planner.courses.find((course) => course.id === requestedCourseId) ??
    planner.courses[0] ??
    null

  const openPicker = (courseId: number, typeKey?: string) => {
    if (courseId !== requestedCourseId) onCourseSelect(courseId)
    setPicker({ courseId, typeKey })
  }

  const openEventPicker = ({ course, section }: SectionEvent) => {
    openPicker(course.id, sectionTypeKey(section.section_code))
  }

  const changeCrop = (next: boolean) => {
    setCollapseEmptyEdges(next)
    try {
      window.localStorage.setItem(
        "planner.collapseEmptyEdges",
        next ? "1" : "0"
      )
    } catch {
      // Private browsing and disabled storage should not block the planner.
    }
  }

  const copyShortlist = async () => {
    const text = formatScheduleShortlist(planner)
    if (!text) {
      toast.error("Choose a section before copying")
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      toast.success("Schedule copied")
    } catch {
      toast.error(
        "Couldn't copy to the clipboard. Check browser permissions and try again."
      )
    }
  }

  const runAutoBuild = () => {
    const snapshot = selectionSnapshot(planner)
    autoBuild.mutate(undefined, {
      onSuccess: () => {
        toast.success("Schedule built", {
          action: {
            label: "Undo",
            onClick: () => {
              restoreSelections.mutate(snapshot, {
                onSuccess: () => {
                  toast.success("Previous selections restored")
                },
                onError: () => {
                  toast.error(
                    "Couldn't restore every selection. Your plan shows the latest saved state."
                  )
                },
              })
            },
          },
        })
      },
    })
  }

  const noCourses = planner.courses.length === 0

  return (
    <PlannerLayout
      aside={
        <>
          <PanelCard>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-title">Find a course</h2>
              {termControl}
            </div>
            <CourseSearch
              key={term}
              term={term}
              termLabel={termLabel}
              addedCodes={addedCodes}
              scheduleId={scheduleId}
              onOpenSyllabus={setSyllabusCode}
              onAdded={openPicker}
            />
          </PanelCard>

          <section className="max-h-[500px] overflow-x-hidden overflow-y-auto rounded-panel border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-title">Courses</h2>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="outline" size="sm" className="gap-1.5">
                      Actions
                      <ChevronDownIcon className="opacity-70" aria-hidden />
                    </Button>
                  }
                />
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Plan actions</DropdownMenuLabel>
                    <DropdownMenuItem
                      className="items-start py-2"
                      disabled={autoBuild.isPending || noCourses}
                      onClick={runAutoBuild}
                    >
                      {autoBuild.isPending ? (
                        <Loader2Icon className="animate-spin" aria-hidden />
                      ) : (
                        <WandSparklesIcon aria-hidden />
                      )}
                      <div className="min-w-0">
                        <p className="leading-none font-medium">Auto-build</p>
                        <p className="mt-1 text-caption font-normal text-muted-foreground">
                          Choose sections that do not overlap.
                        </p>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="items-start py-2"
                      variant="destructive"
                      disabled={resetPlanner.isPending || noCourses}
                      onClick={() => {
                        setConfirmingReset(true)
                      }}
                    >
                      <RotateCcwIcon aria-hidden />
                      <div className="min-w-0">
                        <p className="leading-none font-medium">Reset plan</p>
                        <p className="mt-1 text-caption font-normal text-muted-foreground">
                          Remove all courses and sections from this plan.
                        </p>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="mt-3 space-y-2">
              {noCourses && (
                <p className="text-meta text-muted-foreground">
                  Search above to add your first course.
                </p>
              )}
              {planner.courses.map((course) => (
                <ShortlistCard
                  key={course.id}
                  course={course}
                  isActive={activeCourse?.id === course.id}
                  scheduleId={scheduleId}
                  onOpenSyllabus={setSyllabusCode}
                  onSelect={() => {
                    onCourseSelect(course.id)
                  }}
                  notRefreshed={notRefreshed.includes(course.course_code)}
                />
              ))}
            </div>
          </section>
        </>
      }
    >
      <div className="space-y-4">
        <PlannerAutoRefresh
          planner={planner}
          term={term}
          onUnavailableChange={setNotRefreshed}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {planSwitcher}

            {clashes.size > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="xs"
                      className="text-destructive"
                    />
                  }
                >
                  {conflictPairs.size}{" "}
                  {conflictPairs.size === 1 ? "conflict" : "conflicts"}
                  <ChevronDownIcon aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  className="w-auto max-w-[min(90vw,28rem)]"
                >
                  {Array.from(conflictPairs.entries()).map(([key, pair]) => (
                    <DropdownMenuItem
                      key={key}
                      className="whitespace-normal"
                      onClick={() => {
                        const block = Array.from(
                          document.querySelectorAll<HTMLElement>(
                            `[data-section-id="${pair.sectionId}"][data-day="${pair.day}"]`
                          )
                        ).find((item) => item.getClientRects().length > 0)
                        block?.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                          inline: "center",
                        })
                        block?.focus({ preventScroll: true })
                      }}
                    >
                      {pair.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <div className="flex items-center gap-1.5">
              <Switch
                id="collapse-empty-edges"
                size="sm"
                checked={collapseEmptyEdges}
                onCheckedChange={changeCrop}
              />
              <Label
                htmlFor="collapse-empty-edges"
                className="cursor-pointer text-caption font-normal text-muted-foreground"
              >
                <CropIcon
                  className="size-3.5 shrink-0 opacity-70"
                  aria-hidden
                />
                Crop
              </Label>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="h-7 gap-1 px-2 font-medium text-muted-foreground hover:text-foreground"
              disabled={events.length === 0}
              onClick={() => {
                void copyShortlist()
              }}
            >
              <ClipboardCopyIcon aria-hidden />
              Copy
            </Button>
          </div>
        </div>

        {autoBuild.data && autoBuild.data.unscheduled_courses.length > 0 && (
          <p className="rounded-panel border border-warning bg-warning/10 p-3 text-body">
            Couldn't fit {autoBuild.data.unscheduled_courses.join(", ")} without
            an overlap. Choose their sections yourself.
          </p>
        )}

        <Sheet
          open={activeCourse !== null && picker?.courseId === activeCourse.id}
          onOpenChange={(open) => {
            if (!open) setPicker(null)
          }}
        >
          {activeCourse && (
            <SectionPicker
              key={activeCourse.id}
              course={activeCourse}
              events={events}
              scheduleId={scheduleId}
              typeKey={picker?.typeKey}
              onOpen={(typeKey) => openPicker(activeCourse.id, typeKey)}
            />
          )}
        </Sheet>

        {events.length > 0 && (
          <>
            <div className="md:hidden">
              <ScheduleAgenda
                events={events}
                onSelect={openEventPicker}
                collapseEmptyEdges={collapseEmptyEdges}
                notRefreshed={notRefreshed}
              />
            </div>
            <div className="hidden md:block">
              <WeeklyGrid
                events={events}
                onSelect={openEventPicker}
                collapseEmptyEdges={collapseEmptyEdges}
                notRefreshed={notRefreshed}
              />
            </div>
          </>
        )}
        {events.length === 0 && (
          <Card className="border-dashed p-8 text-center text-meta text-muted-foreground">
            {noCourses
              ? "Your week appears here once you add a course."
              : "Choose a section above to add it to your week."}
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={confirmingReset}
        onOpenChange={setConfirmingReset}
        title="Reset this plan?"
        description="All courses and section choices in this plan will be removed. This can't be undone."
        confirmLabel="Reset plan"
        isPending={resetPlanner.isPending}
        onConfirm={() => {
          resetPlanner.mutate(term, {
            onSuccess: () => {
              setConfirmingReset(false)
            },
          })
        }}
      />
      {syllabusCode && (
        <SyllabusDialog
          code={syllabusCode}
          onClose={() => setSyllabusCode(null)}
        />
      )}
    </PlannerLayout>
  )
}

export function ScheduleBuilderScreen({
  search,
  onSearchChange,
}: {
  search: ScheduleSearch
  onSearchChange: (
    updater: (previous: ScheduleSearch) => ScheduleSearch
  ) => void
}) {
  const { term, plan, course } = search

  const semesters = useQuery(semestersQueryOptions())
  const plansQuery = useQuery(plannerPlansQueryOptions())

  const loadState = resolvePlannerLoadState({
    semesters: {
      status: semesters.status,
      data: semesters.data,
      error: semesters.error,
    },
    plans: {
      status: plansQuery.status,
      data: plansQuery.data,
      error: plansQuery.error,
    },
    requestedTerm: term,
    requestedPlan: plan,
  })
  const activePlanId =
    loadState.status === "ready" ? loadState.activePlanId : null

  const plannerQuery = useQuery({
    ...plannerQueryOptions(activePlanId),
    enabled: activePlanId !== null,
  })

  if (
    [semesters.error, plansQuery.error, plannerQuery.error].some(
      (error) => error instanceof ApiError && error.isUnauthorized
    )
  ) {
    return <CourseSignIn section="planner" />
  }

  if (loadState.status === "pending") {
    return <SkeletonLines />
  }

  if (loadState.status === "error") {
    const query = loadState.source === "semesters" ? semesters : plansQuery
    return (
      <QueryError
        error={loadState.error}
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  }

  if (loadState.status === "no-terms") {
    return (
      <p className="text-meta text-muted-foreground">
        The registrar has not published any terms yet. Check back later.
      </p>
    )
  }

  if (loadState.status === "no-plans") {
    return (
      <EmptyState
        title="Couldn't load your plan"
        description="Your default plan did not load. Try again."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void plansQuery.refetch()
            }}
          >
            Try again
          </Button>
        }
      />
    )
  }

  const { options, planList, activeTerm, activeLabel } = loadState

  const termControl =
    options.length === 1 ? (
      <Badge variant="secondary">{formatTerm(activeLabel)}</Badge>
    ) : (
      <Select
        value={activeTerm}
        onValueChange={(value) => {
          // Base UI reports a cleared select as null; that reads as "no
          // explicit term", the default-to-newest case. Keep the plan:
          // changing term is not leaving it.
          onSearchChange((previous) => ({
            ...previous,
            term: value ?? undefined,
          }))
        }}
      >
        <SelectTrigger size="sm" aria-label="Term" className="w-auto">
          {/* Without this, the trigger shows registrar id "825" instead of
            a useful term label such as "Fall 2026". */}
          <SelectValue>{formatTerm(activeLabel)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {formatTerm(option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )

  const planSwitcher = (
    <PlanSwitcher
      plans={planList.items}
      count={planList.count}
      maxAllowed={planList.max_allowed}
      activeId={activePlanId}
      onSelect={(id) => {
        onSearchChange((previous) => ({ ...previous, plan: id }))
      }}
    />
  )

  if (plannerQuery.isPending || plannerQuery.isError) {
    return (
      <PlannerLayout
        aside={
          <PanelCard>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-title">Find a course</h2>
              {termControl}
            </div>
          </PanelCard>
        }
      >
        <div className="space-y-4">
          {planSwitcher}
          {plannerQuery.isPending ? (
            <SkeletonLines />
          ) : (
            <QueryError
              error={plannerQuery.error}
              onRetry={() => {
                void plannerQuery.refetch()
              }}
            />
          )}
        </div>
      </PlannerLayout>
    )
  }

  return (
    <>
      <PlannerView
        key={activePlanId}
        planner={plannerQuery.data}
        term={activeTerm}
        termLabel={activeLabel}
        scheduleId={activePlanId}
        requestedCourseId={course}
        onCourseSelect={(id) => {
          onSearchChange((previous) => ({ ...previous, course: id }))
        }}
        termControl={termControl}
        planSwitcher={planSwitcher}
      />
    </>
  )
}
