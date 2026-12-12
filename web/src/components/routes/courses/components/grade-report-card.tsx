import { useState } from "react"
import { UsersIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"

import { difficultyLabel, gradeBands } from "@/lib/courses/grades"
import { formatGpa, formatPoints } from "@/lib/courses/gpa"
import { formatTerm, type GradeReport } from "@/lib/courses"

const DIFFICULTY_VARIANT: Record<
  string,
  "success" | "secondary" | "warning" | "destructive"
> = {
  Easy: "success",
  Moderate: "secondary",
  Hard: "warning",
  "Very Hard": "destructive",
}

const LETTER_BANDS = [
  { key: "pct_A", label: "A", tone: "bg-success/75" },
  { key: "pct_B", label: "B", tone: "bg-primary/75" },
  { key: "pct_C", label: "C", tone: "bg-warning/75" },
  {
    key: "pct_D",
    label: "D",
    tone: "bg-[color-mix(in_oklab,var(--warning),var(--destructive)_45%)] opacity-80",
  },
  { key: "pct_F", label: "F", tone: "bg-destructive/75" },
] as const

// Recover a count only when one integer could have produced the reported share.
function letterGradeCount(
  pct: number | null,
  total: number | null,
  roundingMargin: number
): number | null {
  if (pct == null || total == null || total <= 0) return null
  const first = Math.max(
    0,
    Math.ceil(((pct - roundingMargin) * total) / 100 - 1e-9)
  )
  const last = Math.min(
    total,
    Math.floor(((pct + roundingMargin) * total) / 100 + 1e-9)
  )
  return first === last ? first : null
}

function GradeColumn({
  label,
  tone,
  count,
  total,
  pct,
}: {
  label: string
  tone: string
  count: number | null
  total: number | null
  pct: number | null
}) {
  const [open, setOpen] = useState(false)
  const value = pct === null ? "—" : `${formatPoints(pct)}%`
  const chartValue = pct === null ? "—" : `${String(Math.round(pct))}%`
  const barHeight = `${Math.min(100, Math.max(0, pct ?? 0))}%`
  const details =
    count !== null
      ? `${count} of ${total} students (${value})`
      : pct === null
        ? "Grade distribution unavailable"
        : `Estimated ${value} · Grade count unavailable`

  return (
    <li className="min-w-0">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          type="button"
          openOnHover
          aria-label={`Grade ${label}, ${details}`}
          className="flex w-full flex-col items-center gap-0.5 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onFocus={(event) => {
            if (event.currentTarget.matches(":focus-visible")) setOpen(true)
          }}
          onBlur={() => setOpen(false)}
        >
          <span className="flex w-full justify-center pt-[13px]" aria-hidden>
            <span className="relative h-16 w-3">
              {pct !== null && pct > 0 && (
                <span
                  className={cn(
                    "absolute inset-x-0 bottom-0 rounded-t-[2px]",
                    tone
                  )}
                  style={{ height: barHeight }}
                />
              )}
              <span
                className="absolute left-1/2 mb-1 -translate-x-1/2 text-caption leading-none whitespace-nowrap text-muted-foreground"
                style={{ bottom: barHeight }}
              >
                {chartValue}
              </span>
            </span>
          </span>
          <span className="text-muted-foreground">{label}</span>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          initialFocus={false}
          className="w-max max-w-52 gap-0.5 text-caption"
        >
          <strong>Grade {label}</strong>
          <span className="text-muted-foreground">{details}</span>
        </PopoverContent>
      </Popover>
    </li>
  )
}

function GradeDistribution({ report }: { report: GradeReport }) {
  // Registrar used whole percentages for these older reports. The source
  // denominator includes other outcomes, including W/AW when reported.
  const roundingMargin =
    report.term === "FA2023" || report.term === "SP2024" ? 0.5 : 0.05
  const bands = LETTER_BANDS.map((band) => ({
    ...band,
    reported: report[band.key],
    count: letterGradeCount(
      report[band.key],
      report.letters_count,
      roundingMargin
    ),
  }))
  const letterTotal = bands.reduce((sum, band) => sum + (band.count ?? 0), 0)
  const hasCounts =
    letterTotal > 0 &&
    letterTotal <= (report.letters_count ?? 0) &&
    bands.every((band) => band.count !== null)
  const reportedTotal = bands.reduce(
    (sum, band) => sum + (band.reported ?? 0),
    0
  )
  const canEstimate =
    reportedTotal > 0 && bands.every((band) => band.reported !== null)
  const otherGrades = gradeBands(report).filter(
    ({ key }) => key === "pct_P" || key === "pct_I" || key === "pct_AU"
  )

  return (
    <section
      aria-label="Grade distribution"
      className="w-full max-w-48 text-center @sm:justify-self-end"
    >
      {hasCounts || canEstimate ? (
        <ul className="grid grid-cols-5 gap-1 text-center text-caption tabular-nums">
          {bands.map(({ key, label, tone, count, reported }) => (
            <GradeColumn
              key={key}
              label={label}
              tone={tone}
              count={hasCounts ? count : null}
              total={hasCounts ? letterTotal : null}
              pct={
                hasCounts
                  ? ((count ?? 0) / letterTotal) * 100
                  : ((reported ?? 0) / reportedTotal) * 100
              }
            />
          ))}
        </ul>
      ) : (
        <p className="text-caption text-muted-foreground">
          No letter-grade distribution reported.
        </p>
      )}
      {otherGrades.length > 0 && (
        <p className="text-caption text-muted-foreground tabular-nums">
          {otherGrades
            .map(({ label, pct }) => `${label} ${formatPoints(pct)}%`)
            .join(" · ")}
        </p>
      )}
    </section>
  )
}

export function GradeReportCard({
  report,
  jointCourseCodes,
}: {
  report: GradeReport
  jointCourseCodes?: string[]
}) {
  const level = difficultyLabel(report.avg_gpa, report.std_dev)
  const withdrew = report.pct_W_AW

  return (
    <Card size="sm" className="h-full gap-2">
      <CardHeader>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-body font-semibold">
              {report.section
                ? `Section ${report.section}`
                : "Section statistics"}
            </h2>
            {report.term && (
              <Badge variant="secondary" className="shrink-0">
                {formatTerm(report.term)}
              </Badge>
            )}
            <Badge
              variant={DIFFICULTY_VARIANT[level] ?? "outline"}
              className="shrink-0"
            >
              {level}
            </Badge>
          </div>
          {!!jointCourseCodes?.length && (
            <p className="mt-1 text-caption text-muted-foreground">
              Joint section · {jointCourseCodes.join(" / ")}
            </p>
          )}
          <p className="mt-1.5 text-meta text-muted-foreground">
            <UsersIcon
              className="mr-1 inline size-3.5 align-text-bottom"
              aria-hidden
            />
            {report.faculty && (
              <span className="font-medium text-foreground">
                {report.faculty}
                {report.grades_count !== null && " · "}
              </span>
            )}
            {report.grades_count !== null &&
              `based on ${String(report.grades_count)} ${report.grades_count === 1 ? "student" : "students"}`}
          </p>
        </div>
      </CardHeader>

      <CardContent className="@container mt-auto">
        <div className="grid gap-2 border-t border-border pt-1.5 @sm:grid-cols-[minmax(0,1fr)_12rem] @sm:items-center">
          <div className="min-w-0 space-y-1">
            <div className="flex items-baseline gap-1.5">
              <span className="text-display tabular-nums">
                {formatGpa(report.avg_gpa)}
              </span>
              <span className="text-caption text-muted-foreground">GPA</span>
            </div>
            <div className="flex flex-wrap gap-x-3 text-caption text-muted-foreground tabular-nums">
              <span>Median {formatGpa(report.median_gpa)}</span>
              {report.std_dev !== null && (
                <span>±{formatGpa(report.std_dev)} std dev</span>
              )}
            </div>
            <p className="text-caption text-muted-foreground tabular-nums">
              {withdrew === null
                ? "Withdrawals not reported"
                : `${formatPoints(withdrew)}% withdrew`}
            </p>
          </div>
          <GradeDistribution report={report} />
        </div>
      </CardContent>
    </Card>
  )
}
