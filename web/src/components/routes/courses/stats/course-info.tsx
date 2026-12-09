import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { api, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { EmptyState } from "@/components/shared/query/boundary"
import { GradeReportCard } from "@/components/routes/courses/components/grade-report-card"
import { GradeReportGrid } from "./grade-report-grid"

const languages: Record<string, string> = {
  en: "English",
  kk: "Қазақша",
  ru: "Русский",
}
const ALL = "__all__"

function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" aria-label={label}>
            {value || label}
          </Button>
        }
      />
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          value={value || ALL}
          onValueChange={(next) => onChange(next === ALL ? "" : next)}
        >
          <DropdownMenuRadioItem value={ALL}>{label}</DropdownMenuRadioItem>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              {option}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const reportFilters = [
  { key: "term", label: "All semesters" },
  { key: "faculty", label: "All instructors" },
  { key: "section", label: "All sections" },
] as const

export function CourseInfoScreen({
  code,
  term = "",
  faculty = "",
  section = "",
  syllabusSection,
}: {
  code: string
  term?: string
  faculty?: string
  section?: string
  syllabusSection?: string
}) {
  const query = useQuery({
    queryKey: qk.courses.info(code),
    queryFn: () =>
      unwrap(api.GET("/course-info", { params: { query: { code } } })),
  })
  const [language, setLanguage] = useState("en")
  const [filters, setFilters] = useState({ term, faculty, section })
  const course = query.data
  const matchedSection = useRef<HTMLDetailsElement>(null)
  const statistics = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!course) return
    if (syllabusSection)
      matchedSection.current?.scrollIntoView({ block: "start" })
    else if (term || faculty || section)
      statistics.current?.scrollIntoView({ block: "start" })
  }, [course, syllabusSection, term, faculty, section])
  const descriptions = course?.syllabus?.descriptions ?? {}
  const descriptionLanguage = descriptions[language]
    ? language
    : Object.keys(descriptions)[0]
  const reports = course?.grade_reports ?? []
  const visible = reports.filter((report) =>
    reportFilters.every(
      ({ key }) => !filters[key] || report[key] === filters[key]
    )
  )

  return (
    <div className="space-y-4">
      <Button
        variant="ghost"
        size="sm"
        nativeButton={false}
        render={<Link to="/courses/stats" search={{ keyword: code }} />}
      >
        <ArrowLeftIcon data-icon="inline-start" aria-hidden />
        Statistics
      </Button>
      {query.isPending ? (
        <output className="text-sm text-muted-foreground">
          Loading course info…
        </output>
      ) : query.isError ? (
        <EmptyState
          title="Course info unavailable"
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        />
      ) : course ? (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  {course.code !== course.title && (
                    <p className="text-sm font-medium text-muted-foreground">
                      {course.code}
                    </p>
                  )}
                  <h1 className="text-2xl font-semibold">{course.title}</h1>
                  {course.aliases.length > 0 && (
                    <p className="text-sm text-muted-foreground">
                      {course.aliases.join(" · ")}
                    </p>
                  )}
                </div>
                {course.source_url && (
                  <a
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                    href={course.source_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Original syllabus
                    <ExternalLinkIcon data-icon="inline-end" aria-hidden />
                  </a>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {descriptionLanguage ? (
                <>
                  {Object.keys(descriptions).length > 1 && (
                    <div
                      className="flex flex-wrap gap-1.5"
                      aria-label="Description language"
                    >
                      {Object.keys(descriptions).map((locale) => (
                        <Button
                          key={locale}
                          size="sm"
                          variant={
                            locale === descriptionLanguage
                              ? "secondary"
                              : "ghost"
                          }
                          aria-pressed={locale === descriptionLanguage}
                          onClick={() => setLanguage(locale)}
                        >
                          {languages[locale] ?? locale}
                        </Button>
                      ))}
                    </div>
                  )}
                  <p className="max-w-prose text-sm/relaxed">
                    {descriptions[descriptionLanguage]}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No syllabus on file.
                </p>
              )}
              {course.syllabus?.sections?.map((section, index) => (
                <details
                  key={index}
                  ref={
                    section.title === syllabusSection
                      ? matchedSection
                      : undefined
                  }
                  open={section.title === syllabusSection || undefined}
                  className="scroll-mt-24 border-t pt-3 text-sm"
                >
                  <summary className="cursor-pointer font-medium">
                    {section.title}
                  </summary>
                  <ul className="mt-2 space-y-1.5 text-muted-foreground">
                    {section.entries.map((entry, entryIndex) => (
                      <li key={entryIndex}>{entry}</li>
                    ))}
                  </ul>
                </details>
              ))}
            </CardContent>
          </Card>
          <section ref={statistics} className="scroll-mt-24 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Grade statistics</h2>
              <div className="flex flex-wrap gap-2">
                {reportFilters.map(({ key, label }) => {
                  const options = [
                    ...new Set(
                      reports.flatMap((report) =>
                        report[key] ? [report[key]] : []
                      )
                    ),
                  ].sort()
                  return options.length > 1 || filters[key] ? (
                    <Filter
                      key={key}
                      label={label}
                      value={filters[key]}
                      options={options}
                      onChange={(value) =>
                        setFilters((current) => ({ ...current, [key]: value }))
                      }
                    />
                  ) : null
                })}
              </div>
            </div>
            {visible.length > 0 ? (
              <GradeReportGrid
                cards={visible.map((report) => (
                  <GradeReportCard
                    key={report.id}
                    report={report}
                    jointCourseCodes={report.joint_course_codes}
                  />
                ))}
              />
            ) : (
              <EmptyState
                title={
                  reports.length
                    ? "No matching grade reports"
                    : "No grade reports yet"
                }
              />
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
