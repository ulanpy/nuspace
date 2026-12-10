import { ChevronDownIcon } from "lucide-react"
import { useEffect, useRef } from "react"

import type { components } from "@/api/schema"
import {
  assessmentWeights,
  courseOutlineTopics,
  coursePrerequisites,
  extraSyllabusSections,
  shortCourseDescription,
} from "@/lib/courses/syllabus"
import { cn } from "@/lib/utils"

const WEIGHTING = "Assessment Methods Weighting"
const OUTLINE = "Course Outline"

export function CourseOverview({
  syllabus,
  syllabusSection,
}: {
  syllabus: components["schemas"]["Syllabus"] | null
  syllabusSection?: string
}) {
  const matchedSection = useRef<HTMLDivElement>(null)
  const sections = syllabus?.sections ?? []
  const description = shortCourseDescription(syllabus?.descriptions?.en, 2)
  const prerequisites = coursePrerequisites(sections)
  const outline = sections.find(({ title }) => title === OUTLINE)
  const topics = outline ? courseOutlineTopics(outline.entries) : []
  const extraSections = extraSyllabusSections(sections)
  const linkedExtraSection = extraSections.find(({ sourceTitles }) =>
    syllabusSection ? sourceTitles.includes(syllabusSection) : false
  )
  const assessment = sections.find(
    ({ title, entries }) => title === WEIGHTING && entries.length
  )
  const weights = assessment ? assessmentWeights(assessment.entries) : null
  const hasAssessment =
    weights !== null ||
    assessment?.entries.some((entry) =>
      /\d\s*%/.test(entry.replace(/Total weighting\s+[\d.,]+\s*%/gi, ""))
    )
  const sideBySide = hasAssessment && topics.length > 0

  useEffect(() => {
    if (syllabusSection)
      matchedSection.current?.scrollIntoView({ block: "start" })
  }, [syllabusSection])

  return (
    <div className="space-y-6">
      {description ? (
        <p
          lang="en"
          className="max-w-[75ch] text-sm/relaxed whitespace-pre-line text-foreground"
        >
          {description}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          No course description available.
        </p>
      )}

      {prerequisites.length > 0 && (
        <div className="max-w-3xl space-y-2">
          <h3 className="font-semibold">Prerequisites</h3>
          <ul className="space-y-1 text-muted-foreground">
            {prerequisites.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </div>
      )}

      {(hasAssessment || topics.length > 0) && (
        <div
          className={cn(
            "grid items-start gap-5",
            sideBySide && "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-8"
          )}
        >
          {assessment && hasAssessment && (
            <section
              ref={
                syllabusSection === assessment.title
                  ? matchedSection
                  : undefined
              }
              aria-labelledby="assessment-weighting-heading"
              className={cn(
                "min-w-0 scroll-mt-24 space-y-2",
                sideBySide ? "lg:col-start-2 lg:row-start-1" : "lg:max-w-md"
              )}
            >
              <h3 id="assessment-weighting-heading" className="font-semibold">
                Assessment weighting
              </h3>
              {weights ? (
                <dl className="divide-y rounded-lg border">
                  {weights.map(({ label, weight }, index) => (
                    <div
                      key={index}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 px-3 py-1.5"
                    >
                      <dt className="wrap-break-word">{label}</dt>
                      <dd className="text-right font-medium tabular-nums">
                        {weight}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <ul className="space-y-1 wrap-break-word whitespace-pre-line text-muted-foreground">
                  {assessment.entries.map((entry, index) => (
                    <li key={index}>{entry}</li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {topics.length > 0 && (
            <section
              aria-labelledby="course-outline-heading"
              ref={syllabusSection === OUTLINE ? matchedSection : undefined}
              className={cn(
                "max-w-3xl min-w-0 scroll-mt-24 space-y-2",
                sideBySide && "lg:col-start-1 lg:row-start-1"
              )}
            >
              <h3 id="course-outline-heading" className="font-semibold">
                Course outline
              </h3>
              {topics.length === 1 ? (
                <p className="text-sm/relaxed wrap-break-word whitespace-pre-line text-foreground">
                  {topics[0]}
                </p>
              ) : (
                <ol className="list-decimal space-y-1 pl-5 text-sm/normal wrap-break-word text-foreground">
                  {topics.map((topic, index) => (
                    <li key={index}>{topic}</li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </div>
      )}

      {extraSections.length > 0 && (
        <details
          open={linkedExtraSection ? true : undefined}
          className="group/syllabus border-t"
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sm py-2 text-sm font-medium hover:text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            More from the syllabus
            <ChevronDownIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground transition-transform group-open/syllabus:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="max-w-3xl space-y-5 pt-2 pb-1">
            {extraSections.map((extra) => (
              <div
                key={extra.title}
                ref={extra === linkedExtraSection ? matchedSection : undefined}
                className="scroll-mt-24 space-y-1.5"
              >
                <h3 className="font-semibold">{extra.title}</h3>
                {extra.entries.map((entry, index) => (
                  <p
                    key={index}
                    className="text-sm/relaxed wrap-break-word whitespace-pre-line text-muted-foreground"
                  >
                    {entry}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
