import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeftIcon, ChevronDownIcon, ExternalLinkIcon } from "lucide-react"

import { api, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import { GradeReportCard } from "@/components/routes/courses/components/grade-report-card"
import { sortTermsNewestFirst } from "@/lib/courses/terms"
import { EmptyState } from "@/components/shared/query/boundary"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { CourseOverview } from "./course-overview"
import { GradeReportGrid } from "./grade-report-grid"

const ALL = "__all__"
const courseTabClass =
  "text-foreground/80 after:bg-primary dark:text-foreground/80"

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
            <ChevronDownIcon data-icon="inline-end" aria-hidden />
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
  keyword,
  term = "",
  faculty = "",
  section = "",
  syllabusSection,
  onFilterChange,
}: {
  code: string
  keyword?: string
  term?: string
  faculty?: string
  section?: string
  syllabusSection?: string
  onFilterChange: (key: "term" | "faculty" | "section", value: string) => void
}) {
  const query = useQuery({
    queryKey: qk.courses.info(code),
    queryFn: () =>
      unwrap(api.GET("/course-info", { params: { query: { code } } })),
  })
  const filters = { term, faculty, section }
  const course = query.data
  const initialTab =
    !syllabusSection && (term || faculty || section) ? "grades" : "overview"
  const reports = course?.grade_reports ?? []
  const visible = reports.filter((report) =>
    reportFilters.every(
      ({ key }) => !filters[key] || report[key] === filters[key]
    )
  )

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <Button
        variant="ghost"
        size="sm"
        nativeButton={false}
        render={<Link to="/courses/stats" search={{ keyword }} />}
      >
        <ArrowLeftIcon data-icon="inline-start" aria-hidden />
        Back to Course Catalog
      </Button>
      {query.isPending ? (
        <Card
          aria-busy
          aria-label="Loading course information"
          className="gap-0 p-0"
        >
          <div className="space-y-3 p-5 sm:p-6">
            <Skeleton className="h-3 w-24 motion-reduce:animate-none" />
            <Skeleton className="h-7 w-2/5 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-4/5 motion-reduce:animate-none" />
          </div>
        </Card>
      ) : query.isError ? (
        <EmptyState
          title="Course info unavailable"
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        />
      ) : course ? (
        <article aria-labelledby="course-title">
          <Card className="gap-0 p-0">
            <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  <span className="font-medium">{course.code}</span>
                  {Number.isFinite(course.credits) && (
                    <span>· {course.credits} ECTS</span>
                  )}
                </div>
                <h2
                  id="course-title"
                  className="text-2xl font-semibold text-wrap wrap-break-word sm:text-3xl"
                >
                  {course.title}
                </h2>
              </div>
              {course.source_url && (
                <a
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                  href={course.source_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Original syllabus
                  <ExternalLinkIcon data-icon="inline-end" aria-hidden />
                </a>
              )}
            </header>

            <Tabs defaultValue={initialTab} className="gap-0">
              <div className="border-b px-5 sm:px-6">
                <TabsList variant="line" aria-label="Course details">
                  <TabsTrigger value="overview" className={courseTabClass}>
                    Overview
                  </TabsTrigger>
                  <TabsTrigger value="grades" className={courseTabClass}>
                    Grade statistics
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="overview" className="p-5 sm:p-6">
                <CourseOverview
                  syllabus={course.syllabus}
                  syllabusSection={syllabusSection}
                />
              </TabsContent>

              <TabsContent value="grades" className="space-y-4 p-5 sm:p-6">
                <div className="flex flex-wrap gap-2">
                  {reportFilters.map(({ key, label }) => {
                    const values = [
                      ...new Set(
                        reports.flatMap((report) =>
                          report[key] ? [report[key]] : []
                        )
                      ),
                    ]
                    const options =
                      key === "term"
                        ? sortTermsNewestFirst(values)
                        : values.sort()
                    return options.length > 1 || filters[key] ? (
                      <Filter
                        key={key}
                        label={label}
                        value={filters[key]}
                        options={options}
                        onChange={(value) => onFilterChange(key, value)}
                      />
                    ) : null
                  })}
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
                  <p className="text-sm text-muted-foreground">
                    {reports.length
                      ? "No statistics match these filters."
                      : "No grade statistics available."}
                  </p>
                )}
              </TabsContent>
            </Tabs>
          </Card>
        </article>
      ) : null}
    </div>
  )
}
