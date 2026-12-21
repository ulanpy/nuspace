import { useState } from "react"

import { requirementRows } from "@/lib/courses/planner/schedule"
import type { CourseRequirements } from "@/lib/courses/planner/schedule"

/**
 * The two things worth a look before adding a course: its requisites and
 * priorities, and its syllabus. Shared by search results and the shortlist.
 */
export function CourseLinks({
  course,
  onOpenSyllabus,
}: {
  course: CourseRequirements & { course_code: string }
  onOpenSyllabus: (code: string) => void
}) {
  const [open, setOpen] = useState(false)
  const rows = requirementRows(course)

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
        {rows.length > 0 && (
          <span className="text-border" aria-hidden>
            |
          </span>
        )}
        <button
          type="button"
          onClick={() => onOpenSyllabus(course.course_code)}
          className="rounded-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Syllabus
        </button>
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
