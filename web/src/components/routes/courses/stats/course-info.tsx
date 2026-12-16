import { useQuery } from "@tanstack/react-query"
import { ChevronDownIcon } from "lucide-react"

import { api, ApiError, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import { GradeReportCard } from "@/components/routes/courses/components/grade-report-card"
import { formatTerm } from "@/lib/courses"
import { sortTermsNewestFirst } from "@/lib/courses/terms"
import { ExternalLink } from "@/components/shared/external-link"
import { PageHeader } from "@/components/shared/page/header"
import { EmptyState, QueryError } from "@/components/shared/query/boundary"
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
  format = (option) => option,
  onChange,
}: {
  label: string
  value: string
  options: string[]
  format?: (option: string) => string
  onChange: (value: string) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" aria-label={label}>
            {value ? format(value) : label}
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
              {format(option)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const reportFilters = [
  { key: "term", label: "All terms" },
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
    <div className="space-y-6">
      <PageHeader
        mark={false}
        back={{
          label: "Course catalog",
          to: "/courses/stats",
          search: { keyword },
        }}
        title={course?.title ?? <span className="sr-only">Course</span>}
        description={
          course
            ? [
                course.code,
                Number.isFinite(course.credits)
                  ? `${course.credits} ECTS`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        actions={
          course?.source_url ? (
            <ExternalLink
              className={buttonVariants({ variant: "outline", size: "sm" })}
              href={course.source_url}
            >
              Original syllabus
            </ExternalLink>
          ) : undefined
        }
      />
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
      ) : query.isError &&
        query.error instanceof ApiError &&
        query.error.status === 404 ? (
        <EmptyState
          title="Course information not available"
          description={`No Course Info entry was found for ${code}.`}
        />
      ) : query.isError ? (
        <QueryError
          title="Couldn't load this course"
          error={query.error}
          onRetry={() => {
            void query.refetch()
          }}
        />
      ) : course ? (
        <article aria-label="Course details">
          <Card className="gap-0 p-0">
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
                        format={key === "term" ? formatTerm : undefined}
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
                  <p className="text-meta text-muted-foreground">
                    {reports.length
                      ? "No statistics match these filters."
                      : "No grade statistics for this course yet."}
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
