import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import { scheduleSyncStatusQueryOptions } from "@/lib/courses/planner"
import type { PlannerCourse, PlannerSchedule } from "@/lib/courses/planner"
import { compareCourses } from "@/lib/courses/planner/schedule/catalog-changes"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Loader2Icon, XIcon } from "lucide-react"

export function PlannerAutoRefresh({
  planner,
  term,
  onUnavailableChange,
}: {
  planner: PlannerSchedule
  term: string
  onUnavailableChange: (courses: string[]) => void
}) {
  const client = useQueryClient()
  const { data: status } = useQuery(scheduleSyncStatusQueryOptions(term))
  const lastAttempt = useRef<string | null>(null)
  const [changes, setChanges] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (
      !status ||
      status.syncing ||
      !status.last_synced_at ||
      !planner.courses.length
    )
      return
    const version = `${planner.id}:${term}:${status.last_synced_at}:${attempt}`
    if (lastAttempt.current === version) return
    lastAttempt.current = version
    setChecking(true)
    const before = planner
    const storageKey = `planner-catalog-snapshot:${planner.id}:${term}`
    try {
      if (!localStorage.getItem(storageKey)) {
        localStorage.setItem(storageKey, JSON.stringify(before.courses))
      }
    } catch {
      // Updates still work without browser storage.
    }

    void (async () => {
      try {
        const result = await unwrap(
          api.POST("/planner/courses/refresh", {
            params: { query: { schedule_id: planner.id } },
          })
        )
        const unavailable = result.unavailable_courses ?? []
        onUnavailableChange(unavailable)
        const changes = compareCourses(before.courses, result.courses)
        try {
          const stored = localStorage.getItem(storageKey)
          if (stored) {
            const previous = JSON.parse(stored) as PlannerCourse[]
            for (const message of compareCourses(
              previous.filter(
                (course) => !unavailable.includes(course.course_code)
              ),
              result.courses
            )) {
              if (!changes.includes(message)) changes.push(message)
            }
          }
          localStorage.setItem(storageKey, JSON.stringify(result.courses))
        } catch {
          // The plan still refreshes if browser storage is unavailable.
        }
        for (const course of unavailable) {
          changes.push(
            `${course}: couldn't find or load the latest schedule. Showing saved sections.`
          )
        }
        client.setQueryData(qk.courses.planner(planner.id), result)
        setChanges(changes)
        setError(null)
      } catch {
        setError(
          "Could not finish refreshing this schedule. Some courses may have been updated."
        )
      } finally {
        setChecking(false)
      }
    })()
  }, [attempt, client, onUnavailableChange, planner, status, term])

  if (!changes.length && !error && !checking) return null
  if (checking && !changes.length && !error)
    return (
      <p
        role="status"
        className="flex items-center gap-2 text-caption text-muted-foreground"
      >
        <Loader2Icon className="size-3.5 animate-spin" aria-hidden />
        Checking for schedule updates…
      </p>
    )

  return (
    <Card size="sm" role="status" className="gap-2 rounded-panel py-3">
      <CardHeader className="flex grid-cols-[1fr_auto] flex-row items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-medium">
            {error ? "Schedule update" : "Schedule updated"}
          </h2>
          {changes.length > 0 && (
            <Badge variant="secondary">
              {changes.length} {changes.length === 1 ? "change" : "changes"}
            </Badge>
          )}
        </div>
        {changes.length > 0 && (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Dismiss schedule updates"
            onClick={() => setChanges([])}
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </CardHeader>
      {changes.length > 0 && (
        <CardContent>
          <details>
            <summary className="cursor-pointer text-caption text-muted-foreground hover:text-foreground">
              View changes
            </summary>
            <ul className="mt-2 space-y-1 text-caption text-muted-foreground">
              {changes.map((change, index) => (
                <li key={`${index}:${change}`}>{change.replace(/\.$/, "")}</li>
              ))}
            </ul>
          </details>
        </CardContent>
      )}
      {error && (
        <CardContent className="text-caption text-muted-foreground">
          {error}{" "}
          <Button
            variant="link"
            size="sm"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Try again
          </Button>
        </CardContent>
      )}
    </Card>
  )
}
