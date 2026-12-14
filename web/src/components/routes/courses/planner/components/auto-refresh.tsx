import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2Icon } from "lucide-react"

import { api, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import { scheduleSyncStatusQueryOptions } from "@/lib/courses/planner"
import type { PlannerSchedule } from "@/lib/courses/planner"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { ExternalLink } from "@/components/shared/external-link"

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
  const [unavailable, setUnavailable] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [applying, setApplying] = useState(false)
  const [open, setOpen] = useState(false)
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
    let cancelled = false
    setChecking(true)
    void (async () => {
      try {
        const result = await unwrap(
          api.GET("/planner/courses/refresh-preview", {
            params: { query: { schedule_id: planner.id } },
          })
        )
        if (cancelled) return
        setChanges(result.changes ?? [])
        setUnavailable(result.unavailable_courses ?? [])
        onUnavailableChange(result.unavailable_courses ?? [])
        setError(null)
      } catch {
        if (!cancelled) setError("Couldn't check for schedule updates.")
      } finally {
        if (!cancelled) setChecking(false)
      }
    })()
    return () => {
      cancelled = true
      lastAttempt.current = null
    }
  }, [
    attempt,
    onUnavailableChange,
    planner.id,
    planner.courses.length,
    status?.last_synced_at,
    status?.syncing,
    term,
  ])

  const apply = async () => {
    setApplying(true)
    try {
      const result = await unwrap(
        api.POST("/planner/courses/apply-updates", {
          params: { query: { schedule_id: planner.id } },
        })
      )
      client.setQueryData(qk.courses.planner(planner.id), result)
      await client.invalidateQueries({ queryKey: qk.courses.plannerPlans() })
      setOpen(false)
      setChanges([])
      setUnavailable(result.unavailable_courses ?? [])
      onUnavailableChange(result.unavailable_courses ?? [])
      setError(null)
      setAttempt((value) => value + 1)
    } catch {
      setOpen(false)
      setError(
        "Couldn't apply all updates. Some courses may have been updated. Check again."
      )
      setAttempt((value) => value + 1)
    } finally {
      setApplying(false)
    }
  }

  if (!changes.length && !unavailable.length && !error && !checking) return null
  return (
    <div role="status" className="space-y-2">
      {checking && (
        <>
          <Loader2Icon className="size-3.5 animate-spin" aria-hidden /> Checking
          for schedule updates…
        </>
      )}
      {!checking && changes.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-warning/40 bg-warning/10 p-3">
            <div>
              <p className="text-body font-medium">
                Updates available for your schedule
              </p>
              <p className="text-caption text-muted-foreground">
                Your schedule hasn't changed yet.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
              Review changes
            </Button>
          </div>
        </>
      )}
      {!checking && unavailable.length > 0 && (
        <div className="text-caption text-muted-foreground">
          {unavailable.map((course) => (
            <p key={course}>
              {course}: Couldn't verify the latest schedule. Your saved sections
              will stay in the plan.
            </p>
          ))}
          <ExternalLink
            href="https://registrar.nu.edu.kz/course-schedules"
            className="text-primary hover:underline"
          >
            Check Registrar schedule
          </ExternalLink>
        </div>
      )}
      {error && (
        <>
          <span>{error}</span>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Try again
          </Button>
        </>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Review schedule updates"
        confirmLabel="Apply updates"
        destructive={false}
        isPending={applying}
        onConfirm={() => void apply()}
        description={
          <span className="block">
            <span className="block">
              Your plan won’t change until you apply these updates.
            </span>
            <span className="mt-2 block max-h-64 overflow-y-auto">
              {changes.map((change, index) => (
                <span key={`${index}:${change}`} className="mb-1 block">
                  • {change}
                </span>
              ))}
            </span>
            {unavailable.length > 0 && (
              <span className="mt-2 block">
                Couldn't verify the latest schedule for {unavailable.join(", ")}
                . Your saved sections will stay in the plan.
              </span>
            )}
            <ExternalLink
              href="https://registrar.nu.edu.kz/course-schedules"
              className="mt-2 text-primary hover:underline"
            >
              Check Registrar schedule
            </ExternalLink>
          </span>
        }
      />
    </div>
  )
}
