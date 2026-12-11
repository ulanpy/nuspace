import { CourseSignIn } from "../components/course-prompt"
import { ApiError } from "@/api/client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import {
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
import type { AuditResponse, TransferCreditMapping } from "@/lib/courses"
import type { TransferCreditMappingRow } from "@/lib/courses/audit"
import { QueryBoundary } from "@/components/shared/query/boundary"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
  const [mappingRows, setMappingRows] = useState<TransferCreditMappingRow[]>([])
  const [mappingOpen, setMappingOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const pendingAudit = useRef<PendingAuditInput | null>(null)

  const catalog = useQuery(auditCatalogQueryOptions())
  const cached = useQuery(cachedAuditQueryOptions(year, majors[0]))

  const registrarAudit = useRegistrarAudit()
  const transcriptAudit = useTranscriptAudit()
  const resetRegistrarAudit = registrarAudit.reset
  const resetTranscriptAudit = transcriptAudit.reset

  const resetSensitiveMutationState = useCallback(() => {
    // React Query otherwise retains the last mutation variables after settle;
    // those variables include the password or transcript File.
    resetRegistrarAudit()
    resetTranscriptAudit()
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
      toast.error("The audit input has expired. Run the audit again.")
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
  if (
    [catalog.error, cached.error].some(
      (error) => error instanceof ApiError && error.isUnauthorized
    )
  ) {
    return <CourseSignIn section="audit" />
  }

  const runLabel = result ? "Run again" : "Run audit"

  return (
    <div className="space-y-4">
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
        <Card className="gap-0">
          <CardHeader className="space-y-1.5 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <GraduationCap className="size-5 text-primary" aria-hidden />
                  <CardTitle className="text-title">
                    Degree Audit
                  </CardTitle>
                  <Link
                    to="/courses/audit/guide"
                    className="text-caption text-primary hover:underline"
                  >
                    How it works
                  </Link>
                </div>
                <p className="mt-1 text-meta text-muted-foreground">
                  Match your transcript against your degree requirements with
                  registrar or PDF upload.
                </p>
              </div>
              <DialogTrigger render={<Button disabled={isPending} />}>
                <GraduationCap aria-hidden />
                {runLabel}
              </DialogTrigger>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 p-4 pt-0 sm:p-5 sm:pt-0">
            {activeYear && majors.length > 0 && (
              <dl className="grid gap-3 rounded-panel border bg-muted/25 p-3 text-body sm:grid-cols-[minmax(8rem,0.6fr)_repeat(2,minmax(0,1fr))]">
                <div>
                  <dt className="text-caption text-muted-foreground">
                    Admission year
                  </dt>
                  <dd>{activeYear}</dd>
                </div>
                <div>
                  <dt className="text-caption text-muted-foreground">Majors</dt>
                  <dd>{majors.join(", ")}</dd>
                </div>
                <div>
                  <dt className="text-caption text-muted-foreground">Minors</dt>
                  <dd>{minors.join(", ") || "—"}</dd>
                </div>
              </dl>
            )}
            {!auditOpen && auditError !== null && (
              <p className="text-body text-destructive" role="alert">
                {registrarErrorMessage(auditError, "running the audit")}
              </p>
            )}
            <Accordion defaultValue={[]} className="rounded-panel border">
              <AccordionItem value="disclaimer" className="border-0 px-3">
                <AccordionTrigger className="py-2 hover:no-underline">
                  <span className="inline-flex items-center gap-2 text-body font-medium">
                    <ShieldCheck
                      className="size-4 text-muted-foreground"
                      aria-hidden
                    />
                    Important note
                  </span>
                </AccordionTrigger>
                <AccordionContent className="text-meta text-muted-foreground">
                  <p>
                    Please note that the output is preliminary and is based on
                    the Academic Handbook provided by the Academic Advising
                    Office. The handbook itself may contain inaccuracies, and
                    degree requirements may change over time and may not always
                    be fully reflected in it.
                  </p>
                  <p>
                    Therefore, this output should be used as a guiding reference
                    only and not as a final confirmation. Final degree
                    completion requirements are confirmed exclusively by Program
                    Directors.
                  </p>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </CardContent>
        </Card>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {result ? "Run degree audit again" : "Run degree audit"}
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
                    {usePdf ? "Use Registrar instead" : "Upload PDF instead"}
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
                        Download it from the registrar, then upload it here.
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
                        Used to fetch your transcript and kept only in this
                        page’s memory if a transfer-credit rerun is needed.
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

      {result && <AuditResult audit={result} />}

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
    </div>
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
