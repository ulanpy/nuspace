import { useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { FileUp, Loader2, ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"

import {
  registrarErrorMessage,
  registrarSyncTermsQueryOptions,
  useRegistrarPdfSync,
  useRegistrarSync,
} from "@/lib/courses"
import type { RegistrarSyncResponse } from "@/lib/courses"

function SyncSummary({ result }: { result: RegistrarSyncResponse }) {
  const changes = [
    result.added_count > 0 ? `${String(result.added_count)} added` : null,
    result.deleted_count > 0 ? `${String(result.deleted_count)} removed` : null,
    result.kept_count > 0 ? `${String(result.kept_count)} unchanged` : null,
  ].filter(Boolean)

  return (
    <p className="text-sm">
      Synced {result.total_synced} course
      {result.total_synced === 1 ? "" : "s"}
      {result.term_label && ` for ${result.term_label}`}
      {changes.length > 0 && ` — ${changes.join(", ")}`}.
    </p>
  )
}

export function RegistrarSync() {
  const [termId, setTermId] = useState("")
  const [scheduleView, setScheduleView] = useState<"current" | "reg">("current")
  const terms = useQuery(registrarSyncTermsQueryOptions())
  const [password, setPassword] = useState("")
  const [usePdf, setUsePdf] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const sync = useRegistrarSync()
  const pdfSync = useRegistrarPdfSync()

  const active = usePdf ? pdfSync : sync
  const result = active.data
  const selectedTerm = terms.data?.find((term) => term.value === termId)

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label htmlFor="registrar-sync-term">Schedule semester</Label>
        <NativeSelect
          id="registrar-sync-term"
          value={termId}
          onChange={(event) => setTermId(event.target.value)}
          disabled={!terms.data?.length || active.isPending}
          className="w-full"
        >
          <NativeSelectOption value="">
            Select the semester shown on your schedule
          </NativeSelectOption>
          {terms.data?.map((term) => (
            <NativeSelectOption key={term.value} value={term.value}>
              {term.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {terms.isPending && (
          <p className="text-xs text-muted-foreground">Loading semesters…</p>
        )}
        {terms.isError && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void terms.refetch()}
          >
            Retry loading semesters
          </Button>
        )}
        {terms.isSuccess && !terms.data.length && (
          <p className="text-xs text-muted-foreground">
            The schedule catalog has no available semesters.
          </p>
        )}
      </div>
      {usePdf ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const file = fileRef.current?.files?.[0]
            if (file && selectedTerm)
              pdfSync.mutate({ file, termId: selectedTerm.value })
          }}
          className="space-y-3"
        >
          <div className="space-y-1">
            <Label htmlFor="schedule-pdf">Personal schedule PDF</Label>
            <Input
              id="schedule-pdf"
              type="file"
              accept="application/pdf"
              ref={fileRef}
              required
            />
            <p className="text-xs text-muted-foreground">
              Download it from the registrar under My Registrar → Personal
              Schedule, then upload it here.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={pdfSync.isPending || !selectedTerm}
            >
              {pdfSync.isPending && (
                <Loader2 className="animate-spin" aria-hidden />
              )}
              <FileUp aria-hidden />
              Upload and sync
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setUsePdf(false)
              }}
            >
              Use my password instead
            </Button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!selectedTerm) return
            sync.mutate(
              {
                password,
                term_id: selectedTerm.value,
                schedule_view: scheduleView,
              },
              {
                // Held only long enough to make the request.
                onSettled: () => {
                  setPassword("")
                },
              }
            )
          }}
          className="space-y-3"
        >
          <div className="space-y-1">
            <Label htmlFor="registrar-schedule-view">Registrar schedule</Label>
            <NativeSelect
              id="registrar-schedule-view"
              value={scheduleView}
              onChange={(event) =>
                setScheduleView(
                  event.target.value === "reg" ? "reg" : "current"
                )
              }
              disabled={sync.isPending}
              className="w-full"
            >
              <NativeSelectOption value="current">
                Current timetable
              </NativeSelectOption>
              <NativeSelectOption value="reg">
                Registration timetable
              </NativeSelectOption>
            </NativeSelect>
            <p className="text-xs text-muted-foreground">
              Choose the semester shown on this timetable. For another semester,
              upload its Personal Schedule PDF.
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="registrar-password">Registrar password</Label>
            <Input
              id="registrar-password"
              type="password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
              }}
              autoComplete="off"
              required
            />
          </div>

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              Used once to log in to the registrar and never stored — not saved
              to your account, not written to our database, and not kept after
              this request finishes.
            </span>
          </p>

          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={
                sync.isPending || !selectedTerm || password.length === 0
              }
            >
              {sync.isPending && (
                <Loader2 className="animate-spin" aria-hidden />
              )}
              Sync courses
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setUsePdf(true)
                setPassword("")
              }}
            >
              Upload a PDF instead
            </Button>
          </div>
        </form>
      )}

      {active.isError && (
        <p className="text-sm text-destructive" role="alert">
          {registrarErrorMessage(active.error, "syncing your courses")}
        </p>
      )}

      {result && <SyncSummary result={result} />}
    </div>
  )
}
