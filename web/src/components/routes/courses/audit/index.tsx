import { CourseSignIn } from "../components/course-prompt"
import { ApiError } from "@/api/client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import {
  BookOpenIcon,
  GraduationCap,
  Loader2,
  ShieldCheck,
  PlusIcon,
  Upload,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import type { AuditSearch } from "@/routes/_app/courses/audit"
import {
  auditCatalogQueryOptions,
  cachedAuditQueryOptions,
  useRegistrarAudit,
  useTranscriptAudit,
} from "@/lib/courses"
import { AuditResult } from "@/components/routes/courses/components/audit-result"
import { TransferCreditDialog } from "@/components/routes/courses/components/transfer-credit-dialog"
import {
  mergeTransferCreditMappings,
  transferCreditMappingRows,
} from "@/lib/courses/audit"
import { registrarErrorMessage } from "@/lib/courses"
import type {
  AuditResponse,
  DegreeAuditJob,
  TransferCreditMapping,
} from "@/lib/courses"
import type { TransferCreditMappingRow } from "@/lib/courses/audit"
import { Page } from "@/components/shared/page"
import { EmptyState, QueryBoundary } from "@/components/shared/query/boundary"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface AuditSelection {
  year: string
  majors: string[]
  minors: string[]
}

type PendingAuditInput =
  | {
      mode: "registrar"
      selection: AuditSelection
      password: string
      tcMappings: TransferCreditMapping[]
    }
  | {
      mode: "pdf"
      selection: AuditSelection
      file: File
      tcMappings: TransferCreditMapping[]
    }

function sameValues(left: readonly string[], right: readonly string[]) {
  return (
    left.length === right.length && left.every((value) => right.includes(value))
  )
}

function ProgramPicker({
  kind,
  options,
  selected,
  disabled,
  onToggle,
}: {
  kind: "major" | "minor"
  options: readonly string[]
  selected: readonly string[]
  disabled: boolean
  onToggle: (value: string) => void
}) {
  const available = options.filter((option) => !selected.includes(option))
  const label = kind === "major" ? "Majors" : "Minors (optional)"
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-body font-medium">{label}</legend>
      {selected.length > 0 && (
        <ul className="space-y-1">
          {selected.map((program) => (
            <li
              key={program}
              className="flex min-h-8 items-center justify-between gap-2 rounded-control border bg-muted/30 py-0.5 pr-1 pl-2.5 text-body"
            >
              <span className="wrap-break-word">{program}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={disabled}
                aria-label={`Remove ${kind} ${program}`}
                onClick={() => onToggle(program)}
              >
                <XIcon aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Select
        value={null}
        disabled={disabled || available.length === 0}
        onValueChange={(value) => {
          if (value) onToggle(value)
        }}
      >
        <SelectTrigger aria-label={`Add ${kind}`} className="w-full" size="sm">
          <PlusIcon aria-hidden />
          <SelectValue placeholder={`Add ${kind}`} />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {available.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </fieldset>
  )
}

export function DegreeAuditScreen({
  search,
  onSearchChange,
}: {
  search: AuditSearch
  onSearchChange: (updater: (previous: AuditSearch) => AuditSearch) => void
}) {
  const { year, majors = [], minors = [] } = search

  const [password, setPassword] = useState("")
  const [auditOpen, setAuditOpen] = useState(false)
  const [usePdf, setUsePdf] = useState(false)
  const [auditError, setAuditError] = useState<unknown>(null)
  const [latestResult, setLatestResult] = useState<AuditResponse | null>(null)
  const [jobStatus, setJobStatus] = useState<DegreeAuditJob | null>(null)
  const [mappingRows, setMappingRows] = useState<TransferCreditMappingRow[]>([])
  const [mappingOpen, setMappingOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const pendingAudit = useRef<PendingAuditInput | null>(null)

  const catalog = useQuery(auditCatalogQueryOptions())
  const cached = useQuery(cachedAuditQueryOptions(year, majors, minors))

  const registrarAudit = useRegistrarAudit(setJobStatus)
  const transcriptAudit = useTranscriptAudit(setJobStatus)
  const resetRegistrarAudit = registrarAudit.reset
  const resetTranscriptAudit = transcriptAudit.reset

  const resetSensitiveMutationState = useCallback(() => {
    // React Query otherwise retains the last mutation variables after settle;
    // those variables include the password or transcript File.
    resetRegistrarAudit()
    resetTranscriptAudit()
    setJobStatus(null)
  }, [resetRegistrarAudit, resetTranscriptAudit])
  const resetSensitiveMutationStateRef = useRef(resetSensitiveMutationState)
  useEffect(() => {
    resetSensitiveMutationStateRef.current = resetSensitiveMutationState
  }, [resetSensitiveMutationState])

  const clearSensitiveAuditInput = useCallback(() => {
    pendingAudit.current = null
    setPassword("")
    if (fileRef.current) fileRef.current.value = ""
    resetSensitiveMutationState()
  }, [resetSensitiveMutationState])

  useEffect(
    () => () => {
      // A mapping prompt may still hold a registrar password or PDF for its
      // rerun. Component teardown is a terminal path too.
      pendingAudit.current = null
      if (fileRef.current) fileRef.current.value = ""
      resetSensitiveMutationStateRef.current()
    },
    []
  )

  const years = catalog.data?.years ?? []
  const activeYear = years.find((entry) => entry.year === year)?.year
  const availableMajors = activeYear
    ? (years.find((entry) => entry.year === activeYear)?.majors ?? [])
    : []
  const availableMinors = catalog.data?.minors ?? []

  const canRun = Boolean(activeYear) && majors.length > 0

  const latestMatchesSelection =
    latestResult !== null &&
    latestResult.year === activeYear &&
    sameValues(latestResult.majors, majors) &&
    sameValues(latestResult.minors, minors)
  // A freshly run audit wins only while the URL still describes that result.
  const result =
    latestMatchesSelection && latestResult
      ? latestResult
      : (cached.data ?? undefined)

  const toggle = (key: "majors" | "minors", value: string) => {
    const current = key === "majors" ? majors : minors
    const next = current.includes(value)
      ? current.filter((entry) => entry !== value)
      : [...current, value]

    onSearchChange((prev) => ({
      ...prev,
      [key]: next.length > 0 ? next : undefined,
    }))
  }

  const selection = {
    year: activeYear ?? "",
    majors,
    minors,
  }

  const handleAuditSuccess = useCallback(
    (response: AuditResponse, input: PendingAuditInput) => {
      setAuditOpen(false)
      setLatestResult(response)
      setAuditError(null)
      resetSensitiveMutationState()

      if (response.unmapped_tc_courses.length > 0) {
        // Retain only what is required for the user-requested rerun. It never
        // enters browser storage and is cleared on every exit from the prompt.
        pendingAudit.current = input
        setMappingRows(transferCreditMappingRows(response.unmapped_tc_courses))
        setMappingOpen(true)
        setPassword("")
        return
      }

      setMappingOpen(false)
      clearSensitiveAuditInput()
    },
    [clearSensitiveAuditInput, resetSensitiveMutationState]
  )

  const handleAuditFailure = useCallback(
    (error: unknown) => {
      setAuditError(error)
      setMappingOpen(false)
      clearSensitiveAuditInput()
    },
    [clearSensitiveAuditInput]
  )

  const rerunWithMappings = (tcMappings: TransferCreditMapping[]) => {
    const input = pendingAudit.current
    if (!input) {
      setMappingOpen(false)
      toast.error("Your transcript input expired. Run the audit again.")
      return
    }
    const combinedMappings = mergeTransferCreditMappings(
      input.tcMappings,
      tcMappings
    )
    const nextInput: PendingAuditInput = {
      ...input,
      tcMappings: combinedMappings,
    }
    setAuditError(null)
    resetSensitiveMutationState()

    const callbacks = {
      onSuccess: (response: AuditResponse) => {
        handleAuditSuccess(response, nextInput)
        if (response.unmapped_tc_courses.length === 0) {
          toast.success("Transfer credits applied")
        } else {
          toast.warning("Some transfer credits are still unmatched")
        }
      },
      onError: (error: unknown) => {
        handleAuditFailure(error)
      },
    }

    if (nextInput.mode === "registrar") {
      registrarAudit.mutate(
        {
          ...nextInput.selection,
          password: nextInput.password,
          tcMappings: combinedMappings,
        },
        callbacks
      )
    } else {
      transcriptAudit.mutate(
        {
          ...nextInput.selection,
          file: nextInput.file,
          tcMappings: combinedMappings,
        },
        callbacks
      )
    }
  }

  const isPending = registrarAudit.isPending || transcriptAudit.isPending
  const guideButton = (
    <Button
      variant="outline"
      size="sm"
      nativeButton={false}
      render={<Link to="/courses/audit/guide" />}
    >
      <BookOpenIcon aria-hidden />
      How it works
    </Button>
  )

  if (
    [catalog.error, cached.error].some(
      (error) => error instanceof ApiError && error.isUnauthorized
    )
  ) {
    return (
      <Page
        title="Degree audit"
        description="Check your transcript against your degree requirements."
        actions={guideButton}
      >
        <CourseSignIn section="audit" />
      </Page>
    )
  }

  return (
    <Page
      title="Degree audit"
      description="Check your transcript against your degree requirements."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {guideButton}
          {result && (
            <Button
              size="sm"
              disabled={isPending}
              onClick={() => {
                setAuditOpen(true)
              }}
            >
              <GraduationCap aria-hidden />
              Run again
            </Button>
          )}
        </div>
      }
    >
      {activeYear && majors.length > 0 && (
        <dl className="flex flex-wrap gap-x-8 gap-y-2 border-y border-border py-3 text-body">
          <div>
            <dt className="text-caption text-muted-foreground">
              Admission year
            </dt>
            <dd className="font-medium tabular-nums">{activeYear}</dd>
          </div>
          <div>
            <dt className="text-caption text-muted-foreground">Majors</dt>
            <dd className="font-medium">{majors.join(", ")}</dd>
          </div>
          {minors.length > 0 && (
            <div>
              <dt className="text-caption text-muted-foreground">Minors</dt>
              <dd className="font-medium">{minors.join(", ")}</dd>
            </div>
          )}
        </dl>
      )}

      {!auditOpen && auditError !== null && (
        <p className="text-body text-destructive" role="alert">
          {registrarErrorMessage(auditError, "running the audit")}
        </p>
      )}

      {result ? (
        <AuditResult audit={result} />
      ) : (
        <EmptyState
          icon={GraduationCap}
          title="No audit run yet"
          description="Use your registrar login or upload an unofficial transcript PDF to see your remaining requirements."
          action={
            <Button
              disabled={isPending}
              onClick={() => {
                setAuditOpen(true)
              }}
            >
              <GraduationCap aria-hidden />
              Run audit
            </Button>
          }
        />
      )}

      <Accordion defaultValue={[]} className="border-t border-border pt-2">
        <AccordionItem value="disclaimer" className="border-0">
          <AccordionTrigger className="py-2 text-muted-foreground hover:text-foreground hover:no-underline">
            <span className="inline-flex items-center gap-2 text-meta font-medium">
              <ShieldCheck className="size-4" aria-hidden />
              Preliminary handbook check — not an official confirmation
            </span>
          </AccordionTrigger>
          <AccordionContent className="max-w-3xl space-y-2 text-meta text-muted-foreground">
            <p>
              The output is preliminary and based on the Academic Handbook from
              the Academic Advising Office. The handbook may contain
              inaccuracies, and degree requirements change over time without
              always being reflected in it.
            </p>
            <p>
              Use it as a guide, not a final confirmation. Only Program
              Directors confirm that a degree is complete.
            </p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      <Dialog
        open={auditOpen}
        onOpenChange={(open) => {
          if (!open) {
            if (isPending) return
            clearSensitiveAuditInput()
          }
          setAuditOpen(open)
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {result ? "Run audit again" : "Run audit"}
            </DialogTitle>
            <DialogDescription>
              Choose your program and how to import your transcript.
            </DialogDescription>
          </DialogHeader>
          <QueryBoundary query={catalog}>
            {() => (
              <div className="space-y-4">
                <section className="space-y-3" aria-label="Your program">
                  <div className="space-y-1">
                    <Label htmlFor="audit-admission-year">Admission year</Label>
                    <Select
                      value={activeYear ?? null}
                      disabled={isPending}
                      onValueChange={(nextYear) => {
                        onSearchChange((prev) => ({
                          ...prev,
                          year: nextYear ?? undefined,
                          majors: undefined,
                        }))
                      }}
                    >
                      <SelectTrigger
                        id="audit-admission-year"
                        className="w-full"
                      >
                        <SelectValue placeholder="Select year" />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        {years.map((entry) => (
                          <SelectItem key={entry.year} value={entry.year}>
                            {entry.year}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <ProgramPicker
                      kind="major"
                      options={availableMajors}
                      selected={majors}
                      disabled={isPending}
                      onToggle={(value) => toggle("majors", value)}
                    />
                    <ProgramPicker
                      kind="minor"
                      options={activeYear ? availableMinors : []}
                      selected={minors}
                      disabled={isPending}
                      onToggle={(value) => toggle("minors", value)}
                    />
                  </div>
                </section>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <h3 className="text-title">Transcript</h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => {
                      clearSensitiveAuditInput()
                      setAuditError(null)
                      setUsePdf(!usePdf)
                    }}
                  >
                    <Upload aria-hidden />
                    {usePdf
                      ? "Use registrar login instead"
                      : "Upload PDF instead"}
                  </Button>
                </div>
                {usePdf ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      const file = fileRef.current?.files?.[0]
                      if (!file) return

                      clearSensitiveAuditInput()
                      setAuditError(null)
                      const input: PendingAuditInput = {
                        mode: "pdf",
                        selection,
                        file,
                        tcMappings: [],
                      }
                      transcriptAudit.mutate(
                        { ...selection, file },
                        {
                          onSuccess: (response) => {
                            handleAuditSuccess(response, input)
                          },
                          onError: handleAuditFailure,
                        }
                      )
                    }}
                    className="space-y-3"
                  >
                    <div className="space-y-1">
                      <Label htmlFor="transcript-pdf">
                        Unofficial transcript
                      </Label>
                      <Input
                        id="transcript-pdf"
                        type="file"
                        accept="application/pdf"
                        ref={fileRef}
                        required
                      />
                      <p className="text-caption text-muted-foreground">
                        Download it from the registrar.
                      </p>
                    </div>

                    <RunActions
                      hasResult={Boolean(result)}
                      disabled={!canRun || transcriptAudit.isPending}
                      isPending={transcriptAudit.isPending}
                    />
                  </form>
                ) : (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      const input: PendingAuditInput = {
                        mode: "registrar",
                        selection,
                        password,
                        tcMappings: [],
                      }
                      setAuditError(null)
                      resetSensitiveMutationState()
                      setPassword("")
                      pendingAudit.current = null
                      registrarAudit.mutate(
                        { ...selection, password: input.password },
                        {
                          onSuccess: (response) => {
                            handleAuditSuccess(response, input)
                          },
                          onError: handleAuditFailure,
                        }
                      )
                    }}
                    className="space-y-3"
                  >
                    <div className="space-y-1">
                      <Label htmlFor="audit-password">Registrar password</Label>
                      <Input
                        id="audit-password"
                        type="password"
                        value={password}
                        onChange={(event) => {
                          setPassword(event.target.value)
                        }}
                        autoComplete="off"
                        required
                      />
                    </div>

                    <p className="flex items-start gap-2 text-caption text-muted-foreground">
                      <ShieldCheck
                        className="mt-0.5 size-3.5 shrink-0"
                        aria-hidden
                      />
                      <span>
                        Used to fetch your transcript. Kept in this tab only if
                        a transfer-credit rerun needs it.
                      </span>
                    </p>

                    <RunActions
                      hasResult={Boolean(result)}
                      disabled={
                        !canRun ||
                        registrarAudit.isPending ||
                        password.length === 0
                      }
                      isPending={registrarAudit.isPending}
                    />
                  </form>
                )}

                <AuditJobProgress
                  key={jobStatus?.id ?? "idle"}
                  job={jobStatus}
                  active={isPending}
                />

                {auditError !== null && (
                  <p className="text-body text-destructive" role="alert">
                    {registrarErrorMessage(auditError, "running the audit")}
                  </p>
                )}
              </div>
            )}
          </QueryBoundary>
        </DialogContent>
      </Dialog>

      <TransferCreditDialog
        open={mappingOpen}
        rows={mappingRows}
        isPending={registrarAudit.isPending || transcriptAudit.isPending}
        onRowsChange={setMappingRows}
        onSubmit={rerunWithMappings}
        onSkip={() => {
          setMappingOpen(false)
          clearSensitiveAuditInput()
        }}
      />
    </Page>
  )
}

function AuditJobProgress({
  job,
  active,
}: {
  job: DegreeAuditJob | null
  active: boolean
}) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!active || !job) return () => undefined
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => {
      window.clearInterval(interval)
    }
  }, [active, job])

  if (!active || !job || (job.status !== "queued" && job.status !== "running")) {
    return null
  }

  const elapsedSeconds = Math.max(
    0,
    Math.floor((now - Date.parse(job.created_at)) / 1000)
  )
  const minutes = String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")
  const seconds = String(elapsedSeconds % 60).padStart(2, "0")

  return (
    <output className="block text-caption text-muted-foreground">
      {job.status === "queued" ? "Audit queued" : "Running audit"} · {minutes}:
      {seconds}. Usually this takes 10–30 seconds. You can close this page — the
      result will be saved.
    </output>
  )
}

function RunActions({
  hasResult,
  disabled,
  isPending,
}: {
  hasResult: boolean
  disabled: boolean
  isPending: boolean
}) {
  return (
    <div className="flex justify-end pt-1">
      <Button type="submit" disabled={disabled}>
        {isPending ? (
          <Loader2 className="animate-spin" aria-hidden />
        ) : (
          <GraduationCap aria-hidden />
        )}
        {isPending ? "Running audit…" : hasResult ? "Run again" : "Run audit"}
      </Button>
    </div>
  )
}
