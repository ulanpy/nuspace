import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CalendarPlusIcon, DownloadIcon, Loader2Icon } from "lucide-react"
import { toast } from "sonner"

import { ApiError } from "@/api/client"
import { beginReauthentication } from "@/lib/user/functions"
import {
  downloadScheduleIcs,
  scheduleQueryOptions,
  useGoogleScheduleExport,
} from "@/lib/courses"
import { formatScheduleTime, formatTerm, scheduleDays } from "@/lib/courses"
import { EmptyState, QueryBoundary } from "@/components/shared/query/boundary"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export function RegisteredScheduleDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const query = useQuery({ ...scheduleQueryOptions(), enabled: open })
  const google = useGoogleScheduleExport()
  const [downloading, setDownloading] = useState(false)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Weekly timetable</DialogTitle>
          <DialogDescription>
            Your registrar schedule as of the last sync.
          </DialogDescription>
        </DialogHeader>

        <QueryBoundary
          query={query}
          isEmpty={(value) =>
            value === null ||
            value.schedule.data.every((items) => items.length === 0)
          }
          empty={
            <EmptyState
              title="No timetable yet"
              description="Sync your courses to see your weekly timetable."
            />
          }
        >
          {(schedule) =>
            schedule && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-meta text-muted-foreground">
                    {schedule.term_label
                      ? formatTerm(schedule.term_label)
                      : "Current term"}
                    {schedule.last_synced_at &&
                      ` · Synced ${new Date(schedule.last_synced_at).toLocaleString()}`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={downloading}
                      onClick={() => {
                        setDownloading(true)
                        void downloadScheduleIcs()
                          .then(() => {
                            toast.success("Calendar file downloaded")
                          })
                          .catch(() => {
                            toast.error(
                              "Couldn't download the calendar file. Try again."
                            )
                          })
                          .finally(() => {
                            setDownloading(false)
                          })
                      }}
                    >
                      {downloading ? (
                        <Loader2Icon className="animate-spin" aria-hidden />
                      ) : (
                        <DownloadIcon aria-hidden />
                      )}
                      Download .ics file
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={google.isPending}
                      onClick={() => {
                        google.mutate(undefined, {
                          onSuccess: (result) => {
                            if (
                              result.google_errors.includes(
                                "insufficient_google_scope"
                              )
                            ) {
                              toast.warning(
                                "Google Calendar access expired. Sign in again to renew it.",
                                {
                                  action: {
                                    label: "Sign in",
                                    onClick: beginReauthentication,
                                  },
                                }
                              )
                            } else if (result.google_errors.length > 0) {
                              toast.warning(
                                "Synced with warnings. Some events may be missing from Google Calendar."
                              )
                            } else {
                              toast.success(
                                `Added ${String(result.created)} ${result.created === 1 ? "event" : "events"} to Google Calendar`
                              )
                            }
                          },
                          onError: (error) => {
                            if (
                              error instanceof ApiError &&
                              (error.status === 401 || error.status === 403)
                            ) {
                              toast.warning(
                                "Google Calendar access expired. Sign in again to renew it.",
                                {
                                  action: {
                                    label: "Sign in",
                                    onClick: beginReauthentication,
                                  },
                                }
                              )
                            } else {
                              toast.error(
                                "Couldn't sync with Google Calendar. Try again."
                              )
                            }
                          },
                        })
                      }}
                    >
                      {google.isPending ? (
                        <Loader2Icon className="animate-spin" aria-hidden />
                      ) : (
                        <CalendarPlusIcon aria-hidden />
                      )}
                      Add to Google Calendar
                    </Button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {scheduleDays(schedule).map((day) => (
                    <section
                      key={day.label}
                      className="rounded-lg border border-border p-3"
                    >
                      <h3 className="font-medium">{day.label}</h3>
                      {day.items.length === 0 ? (
                        <p className="mt-2 text-meta text-muted-foreground">
                          No classes
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-2">
                          {day.items.map((item) => (
                            <li
                              key={`${item.course_code}-${item.label}-${formatScheduleTime(item)}`}
                              className="text-body"
                            >
                              <p className="font-medium">
                                {formatScheduleTime(item)} · {item.course_code}
                              </p>
                              <p className="text-muted-foreground">
                                {[item.label, item.teacher, item.cab]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
              </div>
            )
          }
        </QueryBoundary>
      </DialogContent>
    </Dialog>
  )
}
