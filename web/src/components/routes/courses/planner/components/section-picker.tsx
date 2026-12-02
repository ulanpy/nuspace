import { useEffect, useRef } from "react"
import { ChevronRightIcon, Loader2, RefreshCcw } from "lucide-react"

import logoUrl from "@/assets/nuspace_logo.svg"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

import { useLoadSections, useSelectSections } from "@/lib/courses/planner"
import {
  DEMAND_LABEL,
  demandLevel,
  demandRatio,
  findClashes,
  formatDays,
  formatRoom,
  groupSectionsByType,
  nextSectionSelection,
  normalizeTitle,
  timedEvents,
  type SectionEvent,
} from "@/lib/courses/planner/schedule"
import type { PlannerCourse, PlannerSection } from "@/lib/courses/planner"

function sectionSummary(section: PlannerSection): string {
  const parts = [
    formatDays(section),
    section.times,
    formatRoom(section.room),
  ].filter(Boolean)

  return parts.length > 0 ? parts.join(" · ") : "Time TBA"
}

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
  const level = demandLevel(demandRatio(section))

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={section.is_selected}
      className={cn(
        "w-full rounded-lg border p-3 text-left text-sm transition-colors disabled:opacity-60",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        section.is_selected
          ? "border-primary bg-primary/10"
          : "hover:bg-muted/50",
        isClashing && "border-destructive bg-destructive/10"
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{section.section_code}</span>
        {section.capacity != null && (
          <span
            className={cn(
              "text-xs tabular-nums",
              level === "full" ? "text-destructive" : "text-muted-foreground"
            )}
            title={DEMAND_LABEL[level]}
          >
            {section.enrollment_snapshot ?? 0}/{section.capacity}
          </span>
        )}
      </div>
      <span className="block text-xs text-muted-foreground">
        {sectionSummary(section)}
      </span>
      {section.faculty && (
        <span className="block truncate text-xs text-muted-foreground">
          {section.faculty}
        </span>
      )}
      {section.selected_count > 0 && (
        <span
          className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums"
          title="Selections in NuSpace plans"
        >
          <img src={logoUrl} alt="" className="size-3 shrink-0" />
          {section.selected_count} chose this
        </span>
      )}
      {isClashing && (
        <span className="mt-1 block text-xs font-medium text-destructive">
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
  open,
  typeKey,
  onOpen,
  onClose,
}: {
  course: PlannerCourse
  events: readonly SectionEvent[]
  scheduleId: number | null
  open: boolean
  typeKey?: string
  onOpen: (typeKey?: string) => void
  onClose: () => void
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
      ? "Could not load sections."
      : "No sections are available for this course."

  return (
    <>
      <section
        aria-label={`${course.course_code} sections`}
        className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3"
      >
        <h3 className="mr-1 text-sm font-semibold">{course.course_code}</h3>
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
                  {selected?.section_code ?? "Choose slot"}
                </span>
                <ChevronRightIcon aria-hidden />
              </Button>
            )
          })
        ) : (
          <output className="text-sm text-muted-foreground">
            {emptyMessage}
          </output>
        )}
        <div className="ml-auto">{refresh}</div>
        {hasSections && loadSections.isError && (
          <p role="alert" className="basis-full text-xs text-destructive">
            Could not refresh the sections.
          </p>
        )}
      </section>

      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
      >
        <SheetContent
          side="right"
          className="data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        >
          <SheetHeader className="border-b border-border pr-12">
            <SheetTitle>{course.course_code} sections</SheetTitle>
            <SheetDescription>
              {normalizeTitle(course.title) || "Choose a time slot."}
            </SheetDescription>
            {groups.length > 1 && (
              <fieldset
                className="mt-2 flex flex-wrap gap-1"
                aria-label="Section types"
              >
                {groups.map((group) => (
                  <Button
                    key={group.typeKey}
                    size="sm"
                    variant={group === activeGroup ? "secondary" : "ghost"}
                    aria-pressed={group === activeGroup}
                    onClick={() => onOpen(group.typeKey)}
                  >
                    {group.label}
                  </Button>
                ))}
              </fieldset>
            )}
          </SheetHeader>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-4">
            {selectSections.isError && (
              <p role="alert" className="text-sm text-destructive">
                Could not save your section selection.
              </p>
            )}
            {activeGroup ? (
              activeGroup.sections.map((section) => {
                const nextIds = nextSectionSelection(
                  course.sections,
                  section.id
                )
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
                <output className="text-sm text-muted-foreground">
                  {emptyMessage}
                </output>
                {refresh}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
