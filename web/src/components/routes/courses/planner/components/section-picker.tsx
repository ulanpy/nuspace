import { useEffect, useRef } from "react"
import { ChevronRightIcon, Loader2, RefreshCcw } from "lucide-react"

import logoUrl from "@/assets/nuspace_logo.svg"
import { Button } from "@/components/ui/button"
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

import { useLoadSections, useSelectSections } from "@/lib/courses/planner"
import {
  DAYS,
  DEMAND_LABEL,
  demandLevel,
  demandRatio,
  findClashes,
  formatRoom,
  groupSectionsByType,
  nextSectionSelection,
  normalizeTitle,
  sectionDays,
  timedEvents,
  type SectionEvent,
} from "@/lib/courses/planner/schedule"
import type { PlannerCourse, PlannerSection } from "@/lib/courses/planner"

interface SectionButtonProps {
  section: PlannerSection
  isClashing: boolean
  onSelect: () => void
  disabled: boolean
}

function SectionButton({
  section,
  isClashing,
  onSelect,
  disabled,
}: SectionButtonProps) {
  const capacity = section.capacity ?? 0
  const enrolled = section.enrollment_snapshot
  const demand =
    capacity > 0 && (enrolled != null || section.selected_count > 0)
      ? DEMAND_LABEL[demandLevel(demandRatio(section))]
      : null
  const days = new Set(sectionDays(section))

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={section.is_selected}
      className={cn(
        "w-full rounded-panel border border-border bg-card p-3 text-left text-body transition-colors disabled:opacity-60",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        section.is_selected
          ? "border-primary bg-primary/5 ring-1 ring-primary/30"
          : "hover:bg-muted/50",
        isClashing && "border-destructive bg-destructive/10"
      )}
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{section.section_code}</span>
        <span className="flex gap-0.5" aria-hidden>
          {DAYS.map((day) => (
            <span
              key={day.key}
              className={cn(
                "grid size-5 place-items-center rounded-tile text-caption font-medium",
                days.has(day.key)
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/50 text-muted-foreground"
              )}
            >
              {day.key}
            </span>
          ))}
        </span>
      </span>
      <span className="mt-1 block text-caption font-medium tabular-nums">
        {[
          DAYS.filter((day) => days.has(day.key))
            .map((day) => day.key)
            .join(" "),
          section.times,
        ]
          .filter(Boolean)
          .join(" · ") || "Time TBA"}
      </span>
      <span className="mt-1.5 flex flex-wrap gap-x-3 text-caption text-muted-foreground">
        {section.faculty && <span>{section.faculty}</span>}
        {formatRoom(section.room) && <span>{formatRoom(section.room)}</span>}
      </span>
      {capacity > 0 && (
        <span className="mt-1 flex flex-wrap gap-x-1.5 text-caption text-muted-foreground tabular-nums">
          {demand && <span>{demand} ·</span>}
          <span>
            {enrolled != null
              ? `${enrolled} of ${capacity} enrolled`
              : `${capacity} seats`}
          </span>
        </span>
      )}
      {section.selected_count > 0 && (
        <span
          className="mt-1 inline-flex items-center gap-1.5 text-caption text-muted-foreground tabular-nums"
          title="Selections in NuSpace plans"
        >
          <img src={logoUrl} alt="" className="size-3 shrink-0" />
          {section.selected_count} chose this
        </span>
      )}
      {isClashing && (
        <span className="mt-1 block text-caption font-medium text-destructive">
          Conflicts with another selected section
        </span>
      )}
    </button>
  )
}

export function SectionPicker({
  course,
  events,
  scheduleId,
  typeKey,
  onOpen,
}: {
  course: PlannerCourse
  events: readonly SectionEvent[]
  scheduleId: number | null
  typeKey?: string
  onOpen: (typeKey?: string) => void
}) {
  const loadSections = useLoadSections({ scheduleId })
  const { mutate: load } = loadSections
  const selectSections = useSelectSections({ scheduleId })
  const attemptedLoad = useRef(false)
  const hasSections = course.sections.length > 0

  useEffect(() => {
    if (hasSections || attemptedLoad.current) return
    attemptedLoad.current = true
    load({ courseId: course.id })
  }, [course.id, hasSections, load])

  const groups = groupSectionsByType(course.sections)
  const activeGroup =
    groups.find((group) => group.typeKey === typeKey) ?? groups[0]
  const activeSelection = activeGroup?.sections.find(
    (section) => section.is_selected
  )
  const loading =
    loadSections.isPending || (!hasSections && loadSections.isIdle)
  const refreshing = loadSections.isPending && loadSections.variables.refresh
  const selectionDisabled = refreshing || selectSections.isPending

  const refresh = (
    <Button
      size="sm"
      variant="ghost"
      disabled={loading || selectSections.isPending}
      onClick={() => load({ courseId: course.id, refresh: true })}
    >
      {loading ? (
        <Loader2 className="animate-spin" aria-hidden />
      ) : (
        <RefreshCcw aria-hidden />
      )}
      {loadSections.isError ? "Retry" : "Refresh"}
    </Button>
  )

  const emptyMessage = loading
    ? "Loading sections…"
    : loadSections.isError
      ? "Couldn't load sections. Try again."
      : "No sections for this course yet."

  return (
    <>
      <section
        aria-label={`${course.course_code} sections`}
        className="flex flex-wrap items-center gap-2 rounded-panel border border-border bg-card p-3"
      >
        <h3 className="mr-1 text-title">{course.course_code}</h3>
        {hasSections ? (
          groups.map((group) => {
            const selected = group.sections.find(
              (section) => section.is_selected
            )
            return (
              <Button
                key={group.typeKey}
                variant={selected ? "secondary" : "outline"}
                size="sm"
                onClick={() => onOpen(group.typeKey)}
              >
                {group.label}
                <span className="text-muted-foreground">
                  {selected?.section_code ?? "Choose a section"}
                </span>
                <ChevronRightIcon aria-hidden />
              </Button>
            )
          })
        ) : (
          <output className="text-meta text-muted-foreground">
            {emptyMessage}
          </output>
        )}
        <div className="ml-auto">{refresh}</div>
        {hasSections && loadSections.isError && (
          <p role="alert" className="basis-full text-caption text-destructive">
            Couldn't refresh sections. Try again.
          </p>
        )}
      </section>

      <SheetContent
        side="right"
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <SheetHeader className="gap-1 border-b border-border pr-12">
          <SheetTitle className="text-title">
            {course.course_code}
            {activeGroup && (
              <span className="font-normal text-muted-foreground">
                {" "}
                · {activeGroup.label}
              </span>
            )}
          </SheetTitle>
          <SheetDescription>
            {normalizeTitle(course.title) || "Choose a section."}
          </SheetDescription>
          {groups.length > 0 && (
            <fieldset
              className="mt-2 flex flex-wrap gap-1"
              aria-label="Section types"
            >
              {groups.map((group) => (
                <Button
                  key={group.typeKey}
                  size="sm"
                  variant={group === activeGroup ? "default" : "secondary"}
                  className="rounded-full"
                  aria-pressed={group === activeGroup}
                  onClick={() => onOpen(group.typeKey)}
                >
                  {group.label}
                  {group.sections
                    .filter((section) => section.is_selected)
                    .map((section) => (
                      <span key={section.id}>{section.section_code}</span>
                    ))}
                </Button>
              ))}
            </fieldset>
          )}
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          {selectSections.isError && (
            <p role="alert" className="text-body text-destructive">
              Couldn't save your section choice. Try again.
            </p>
          )}
          {activeGroup && (
            <div className="flex items-center justify-between pb-1">
              <p className="text-caption text-muted-foreground">
                {activeGroup.sections.length}{" "}
                {activeGroup.sections.length === 1 ? "option" : "options"}
              </p>
              <Button
                variant="ghost"
                size="sm"
                disabled={!activeSelection || selectionDisabled}
                onClick={() => {
                  const sectionIds = course.sections
                    .filter(
                      (section) =>
                        section.is_selected &&
                        section.id !== activeSelection?.id
                    )
                    .map((section) => section.id)
                  selectSections.mutate({ courseId: course.id, sectionIds })
                }}
              >
                Deselect
              </Button>
            </div>
          )}
          {activeGroup ? (
            activeGroup.sections.map((section) => {
              const nextIds = nextSectionSelection(course.sections, section.id)
              const proposedEvents = [
                ...events.filter((event) => event.course.id !== course.id),
                ...course.sections
                  .filter((candidate) => nextIds.includes(candidate.id))
                  .map((candidate) => ({ course, section: candidate })),
              ]
              return (
                <SectionButton
                  key={section.id}
                  section={section}
                  isClashing={findClashes(timedEvents(proposedEvents)).has(
                    section.id
                  )}
                  disabled={selectionDisabled}
                  onSelect={() => {
                    const sectionIds = section.is_selected
                      ? nextIds.filter((id) => id !== section.id)
                      : nextIds
                    selectSections.mutate({ courseId: course.id, sectionIds })
                  }}
                />
              )
            })
          ) : (
            <div className="flex items-center justify-between gap-2">
              <output className="text-meta text-muted-foreground">
                {emptyMessage}
              </output>
              {refresh}
            </div>
          )}
        </div>
      </SheetContent>
    </>
  )
}
