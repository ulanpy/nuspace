import { useState } from "react"
import { ExternalLink } from "@/components/shared/external-link"

import { requirementRows } from "@/lib/courses/planner/schedule"
import type { CourseRequirements } from "@/lib/courses/planner/schedule"

/**
 * The two things worth a look before adding a course: its requisites and
 * priorities, and its syllabus. Used under a search result and under a course
 * in the shortlist, so both read the same.
 *
 * Renders nothing when the course has neither.
 */
export function CourseLinks({
  course,
  syllabus,
}: {
  course: CourseRequirements
  syllabus: string | undefined
}) {
  const [open, setOpen] = useState(false)
  const rows = requirementRows(course)
  if (rows.length === 0 && !syllabus) return null

  return (
    <div className="mt-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption">
        {rows.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open)
            }}
            className="rounded-sm text-left font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Priorities &amp; requisites
          </button>
        )}
        {rows.length > 0 && syllabus && (
          <span className="text-border" aria-hidden>
            |
          </span>
        )}
        {syllabus && (
          <ExternalLink
            href={syllabus}
            className="gap-1 font-medium text-primary hover:underline"
          >
            Syllabus
          </ExternalLink>
        )}
      </div>

      {open && (
        <dl className="mt-2 space-y-2 rounded-control bg-muted/40 p-2 text-caption">
          {rows.map(([label, text]) => (
            <div key={label}>
              <dt className="font-medium text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 whitespace-pre-wrap">{text}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
