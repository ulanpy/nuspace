import { useQuery } from "@tanstack/react-query"
import { RefreshCwIcon } from "lucide-react"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useMinuteNow } from "@/hooks/use-minute-now"
import { semestersQueryOptions } from "@/lib/courses"
import { scheduleSyncStatusQueryOptions } from "@/lib/courses/planner"
import { minutesUntilScheduleCheck } from "@/lib/courses/planner/schedule"
import { hostOf } from "@/lib/hosts"
import { cn, formatRelative } from "@/lib/utils"

// Allow 15 minutes after the hourly sync for parsing and indexing.
const syncDelayMs = 75 * 60_000
const shortRelativeTime = new Intl.RelativeTimeFormat("en", { style: "short" })

function syncAge(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (minutes === 0) return "just now"
  if (minutes < 60) return shortRelativeTime.format(-minutes, "minute")
  return formatRelative(iso, now)
}

export function ScheduleFreshness({
  requestedTerm,
}: {
  requestedTerm?: string
}) {
  const now = useMinuteNow()
  const { data: terms } = useQuery(semestersQueryOptions())
  const term = terms?.some((option) => option.value === requestedTerm)
    ? requestedTerm
    : terms?.[0]?.value
  const { data: status, isError } = useQuery({
    ...scheduleSyncStatusQueryOptions(term),
    enabled: term !== undefined,
  })

  if (!status) {
    return isError ? (
      <span className="text-meta">Schedule freshness unavailable</span>
    ) : null
  }

  const {
    last_synced_at: lastSyncedAt,
    syncing,
    automatic,
    local_snapshot: local,
  } = status
  if (local) {
    const snapshotDate = lastSyncedAt
      ? new Intl.DateTimeFormat("en-GB", {
          dateStyle: "medium",
          timeZone: "UTC",
        }).format(new Date(lastSyncedAt))
      : null
    return (
      <span className="text-meta">
        Local schedule snapshot{snapshotDate && ` · ${snapshotDate}`}
      </span>
    )
  }

  const delayed =
    !syncing &&
    automatic &&
    lastSyncedAt !== null &&
    now - Date.parse(lastSyncedAt) >= syncDelayMs
  const hostname = typeof window === "undefined" ? "" : window.location.hostname
  const environment = hostOf(hostname)?.environment
  const nextSync =
    automatic && (environment === "production" || environment === "staging")
      ? minutesUntilScheduleCheck(now, environment)
      : null
  const lastSyncLabel = lastSyncedAt
    ? `Last synced with Registrar ${syncAge(lastSyncedAt, now)}`
    : "Last sync time unavailable"

  return (
    <span className="inline-flex items-center gap-1.5 text-meta text-muted-foreground">
      <span>
        {syncing ? "Syncing with Registrar…" : lastSyncLabel}
        {delayed && " · Sync delayed"}
      </span>
      {automatic && (
        <Tooltip>
          <TooltipTrigger
            type="button"
            aria-label="Automatic sync schedule"
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
          >
            <RefreshCwIcon
              aria-hidden
              className={cn(
                "size-3",
                syncing &&
                  "text-blue-600 motion-safe:animate-spin dark:text-blue-400",
                delayed && "text-amber-600 dark:text-amber-400",
                lastSyncedAt &&
                  !syncing &&
                  !delayed &&
                  "text-emerald-600 dark:text-emerald-400"
              )}
            />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            <span>
              {nextSync !== null && (
                <>
                  Next automatic sync in {nextSync}{" "}
                  {nextSync === 1 ? "minute" : "minutes"}.
                  <br />
                </>
              )}
              Schedule data is refreshed every hour.
            </span>
          </TooltipContent>
        </Tooltip>
      )}
    </span>
  )
}
