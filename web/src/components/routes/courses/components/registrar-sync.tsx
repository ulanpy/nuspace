import { useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { FileUp, Loader2, ShieldCheck } from "lucide-react"

import { FormActions } from "@/components/shared/form/form-actions"
import { FormField } from "@/components/shared/form/form-field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import {
  registrarErrorMessage,
  registrarSyncTermsQueryOptions,
  useRegistrarPdfSync,
  useRegistrarSync,
} from "@/lib/courses"
import { formatTerm } from "@/lib/courses"
import type { RegistrarSyncResponse } from "@/lib/courses"

function SyncSummary({ result }: { result: RegistrarSyncResponse }) {
  const changes = [
    result.added_count > 0 ? `${String(result.added_count)} added` : null,
    result.deleted_count > 0 ? `${String(result.deleted_count)} removed` : null,
    result.kept_count > 0 ? `${String(result.kept_count)} unchanged` : null,
  ].filter(Boolean)

  return (
    <p className="text-body">
      Synced {result.total_synced} course
      {result.total_synced === 1 ? "" : "s"}
      {result.term_label && ` for ${formatTerm(result.term_label)}`}
      {changes.length > 0 && ` — ${changes.join(", ")}`}.
    </p>
  )
}

export function RegistrarSync({
  onSynced,
}: {
  /** Called after a successful import so the caller can focus its term. */
  onSynced?: (result: RegistrarSyncResponse) => void
}) {
  const [termId, setTermId] = useState("")
  const terms = useQuery(registrarSyncTermsQueryOptions())
  const [password, setPassword] = useState("")
  const [usePdf, setUsePdf] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const sync = useRegistrarSync()
  const pdfSync = useRegistrarPdfSync()

  const active = usePdf ? pdfSync : sync
  const result = active.data
  const selectedTerm =
    terms.data?.find((term) => term.value === termId) ?? terms.data?.[0]

  return (
    <div className="space-y-4">
      <FormField
        label="Term"
        htmlFor="registrar-sync-term"
        helper={
          terms.isPending
            ? "Loading terms…"
            : terms.isSuccess && !terms.data.length
              ? "No terms are available yet."
              : undefined
        }
      >
        <Select
          value={selectedTerm?.value ?? null}
          onValueChange={(value) => setTermId(value ?? "")}
          disabled={!terms.data?.length || active.isPending}
        >
          <SelectTrigger id="registrar-sync-term" className="w-full">
            <SelectValue placeholder="Select a term">
              {selectedTerm ? formatTerm(selectedTerm.label) : null}
            </SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {terms.data?.map((term) => (
              <SelectItem key={term.value} value={term.value}>
                {formatTerm(term.label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {terms.isError && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void terms.refetch()}
          >
            Reload terms
          </Button>
        )}
      </FormField>
      {usePdf ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const file = fileRef.current?.files?.[0]
            if (file && selectedTerm)
              pdfSync.mutate(
                { file, termId: selectedTerm.value },
                { onSuccess: onSynced }
              )
          }}
          className="space-y-3"
        >
          <FormField
            label="Personal schedule PDF"
            htmlFor="schedule-pdf"
            helper="Download it from the registrar under My Registrar → Personal Schedule."
          >
            <Input
              id="schedule-pdf"
              type="file"
              accept="application/pdf"
              ref={fileRef}
              required
            />
          </FormField>

          <FormActions>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setUsePdf(false)
              }}
            >
              Use password instead
            </Button>
            <Button type="submit" disabled={pdfSync.isPending || !selectedTerm}>
              {pdfSync.isPending ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <FileUp aria-hidden />
              )}
              Upload and sync
            </Button>
          </FormActions>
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
              },
              {
                onSuccess: onSynced,
                // Held only long enough to make the request.
                onSettled: () => {
                  setPassword("")
                },
              }
            )
          }}
          className="space-y-3"
        >
          <FormField label="Registrar password" htmlFor="registrar-password">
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
          </FormField>

          <p className="flex items-start gap-2 text-meta text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Used once to sign in to the registrar. It is never stored or kept
              after the request finishes.
            </span>
          </p>

          <FormActions>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setUsePdf(true)
                setPassword("")
              }}
            >
              Upload PDF instead
            </Button>
            <Button
              type="submit"
              disabled={
                sync.isPending || !selectedTerm || password.length === 0
              }
            >
              {sync.isPending && (
                <Loader2 className="animate-spin" aria-hidden />
              )}
              Sync courses
            </Button>
          </FormActions>
        </form>
      )}

      {active.isError && (
        <p className="text-body text-destructive" role="alert">
          {registrarErrorMessage(active.error, "syncing your courses")}
        </p>
      )}

      {result && <SyncSummary result={result} />}
    </div>
  )
}
