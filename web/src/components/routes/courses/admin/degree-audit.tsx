import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import { qk } from "@/api/query-keys"
import { Page } from "@/components/shared/page"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { usePermissions } from "@/hooks/use-session"
import {
  adminDegreeAuditProgramsQueryOptions,
  adminDegreeAuditRequirementsQueryOptions,
  adminDegreeAuditSpecialQueryOptions,
  adminDegreeAuditYearsQueryOptions,
  createAdminProgram,
  createAdminYear,
  deleteAdminProgram,
  deleteAdminRequirement,
  deleteAdminSpecial,
  deleteAdminYear,
  upsertAdminRequirement,
  upsertAdminSpecial,
  type DegreeRequirementAdmin,
  type DegreeRequirementUpsert,
  type DegreeSpecialRequirementAdmin,
  type DegreeSpecialRequirementUpsert,
} from "@/lib/courses/degree-audit-admin"

type ProgramType = "major" | "minor"

function toProgramType(value: string): ProgramType {
  return value === "minor" ? "minor" : "major"
}

function linesToArray(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
}

function arrayToLines(values: string[]): string {
  return values.join("\n")
}

export function DegreeAuditAdminScreen() {
  const { isAdmin } = usePermissions()

  if (!isAdmin) {
    return (
      <Page
        title="Degree audit admin"
        description="You need an admin account to manage degree requirements."
      >
        <p className="text-body text-muted-foreground">
          Ask an administrator to grant your account the admin role.
        </p>
      </Page>
    )
  }

  return <DegreeAuditAdmin />
}

function DegreeAuditAdmin() {
  const [mode, setMode] = useState<ProgramType>("major")
  const [year, setYear] = useState("")
  const [program, setProgram] = useState("")

  const [dialog, setDialog] = useState<
    | { kind: "year" }
    | { kind: "program" }
    | { kind: "requirement"; requirement?: DegreeRequirementAdmin }
    | { kind: "special"; special?: DegreeSpecialRequirementAdmin }
    | null
  >(null)

  const mutations = useAdminMutations()

  const years = useQuery(adminDegreeAuditYearsQueryOptions())
  const yearOptions = useMemo(
    () => [...(years.data ?? [])].sort(),
    [years.data]
  )
  // Resolve to the first option while the selection is still empty, so the
  // queries below use the visible selection — not the "" placeholder state.
  const activeYear = yearOptions.includes(year) ? year : (yearOptions[0] ?? "")

  const programs = useQuery(
    adminDegreeAuditProgramsQueryOptions(
      mode,
      mode === "major" ? activeYear : null
    )
  )
  const programOptions = useMemo(
    () => (programs.data ?? []).map((p) => p.program_name),
    [programs.data]
  )
  const activeProgram = programOptions.includes(program)
    ? program
    : (programOptions[0] ?? "")

  const requirements = useQuery(
    adminDegreeAuditRequirementsQueryOptions(
      mode,
      activeProgram,
      mode === "major" ? activeYear : null
    )
  )

  const selectedProgram = (programs.data ?? []).find(
    (p) => p.program_name === activeProgram
  )

  return (
    <Page
      title="Degree audit admin"
      description="Manage admission years, majors, minors, requirements and special pools."
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog({ kind: "year" })}
          >
            <PlusIcon aria-hidden /> Add year
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog({ kind: "program" })}
          >
            <PlusIcon aria-hidden /> Add program
          </Button>
        </>
      }
    >
      <Tabs defaultValue="requirements">
        <TabsList>
          <TabsTrigger value="requirements">Requirements</TabsTrigger>
          <TabsTrigger value="special">Special pools</TabsTrigger>
        </TabsList>

        <TabsContent value="requirements" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect
              value={mode}
              onChange={(event) => {
                setMode(toProgramType(event.target.value))
                setProgram("")
              }}
            >
              <NativeSelectOption value="major">Major</NativeSelectOption>
              <NativeSelectOption value="minor">Minor</NativeSelectOption>
            </NativeSelect>

            {mode === "major" && (
              <NativeSelect
                value={activeYear}
                onChange={(e) => setYear(e.target.value)}
              >
                {yearOptions.map((option) => (
                  <NativeSelectOption key={option} value={option}>
                    {option}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}

            <NativeSelect
              value={activeProgram}
              onChange={(e) => setProgram(e.target.value)}
            >
              {programOptions.map((option) => (
                <NativeSelectOption key={option} value={option}>
                  {option}
                </NativeSelectOption>
              ))}
            </NativeSelect>

            <Button
              size="sm"
              disabled={!selectedProgram}
              onClick={() => setDialog({ kind: "requirement" })}
            >
              <PlusIcon aria-hidden /> Add course
            </Button>

            {mode === "major" && (
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                disabled={!activeYear}
                onClick={() => {
                  if (
                    confirm(`Delete year ${activeYear} and all its majors?`)
                  ) {
                    mutations.deleteYear.mutate(activeYear)
                  }
                }}
              >
                <Trash2Icon aria-hidden /> Delete year
              </Button>
            )}
            {selectedProgram && (
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={() => {
                  if (
                    confirm(`Delete ${mode} "${selectedProgram.program_name}"?`)
                  ) {
                    mutations.deleteProgram.mutate(selectedProgram.id)
                  }
                }}
              >
                <Trash2Icon aria-hidden /> Delete program
              </Button>
            )}
          </div>

          <RequirementsTable
            requirements={requirements.data ?? []}
            isLoading={requirements.isLoading}
            onEdit={(requirement) =>
              setDialog({ kind: "requirement", requirement })
            }
            onDelete={(id) => mutations.deleteRequirement.mutate(id)}
          />
        </TabsContent>

        <TabsContent value="special" className="space-y-4">
          <Button size="sm" onClick={() => setDialog({ kind: "special" })}>
            <PlusIcon aria-hidden /> Add pool
          </Button>
          <SpecialPoolsTable
            onEdit={(special) => setDialog({ kind: "special", special })}
            onDelete={(id) => mutations.deleteSpecial.mutate(id)}
          />
        </TabsContent>
      </Tabs>

      {dialog?.kind === "year" && (
        <YearDialog
          years={yearOptions}
          onClose={() => setDialog(null)}
          onCreated={(created) => {
            setYear(created)
            setProgram("")
          }}
        />
      )}
      {dialog?.kind === "program" && (
        <ProgramDialog
          defaultType={mode}
          defaultYear={activeYear}
          years={yearOptions}
          majors={programOptions}
          minors={(programs.data ?? [])
            .filter((p) => p.program_type === "minor")
            .map((p) => p.program_name)}
          onClose={() => setDialog(null)}
          onCreated={(created) => {
            setMode(toProgramType(created.program_type))
            if (created.program_type === "major" && created.year)
              setYear(created.year)
            setProgram(created.program_name)
          }}
        />
      )}
      {dialog?.kind === "requirement" && selectedProgram && (
        <RequirementDialog
          programType={mode}
          programName={selectedProgram.program_name}
          year={mode === "major" ? activeYear : null}
          requirement={dialog.requirement}
          nextPosition={(requirements.data ?? []).reduce(
            (max, req) => Math.max(max, req.position + 1),
            0
          )}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "special" && (
        <SpecialDialog
          special={dialog.special}
          onClose={() => setDialog(null)}
        />
      )}
    </Page>
  )
}

function useInvalidateAdmin() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({
      queryKey: qk.courses.adminDegreeAudit.all(),
    })
  }
}

function useErrorToast() {
  return (error: unknown) =>
    toast.error(apiErrorMessage(error, "Something went wrong"))
}

/** Inline hook so the parent screen owns the mutations + invalidation. */
function useAdminMutations() {
  const invalidate = useInvalidateAdmin()
  const onError = useErrorToast()

  const createYear = useMutation({
    mutationFn: createAdminYear,
    onSuccess: () => {
      toast.success("Year created")
      invalidate()
    },
    onError,
  })
  const deleteYear = useMutation({
    mutationFn: deleteAdminYear,
    onSuccess: () => {
      toast.success("Year deleted")
      invalidate()
    },
    onError,
  })
  const createProgram = useMutation({
    mutationFn: createAdminProgram,
    onSuccess: () => {
      toast.success("Program created")
      invalidate()
    },
    onError,
  })
  const deleteProgram = useMutation({
    mutationFn: deleteAdminProgram,
    onSuccess: () => {
      toast.success("Program deleted")
      invalidate()
    },
    onError,
  })
  const upsertRequirement = useMutation({
    mutationFn: ({
      payload,
      id,
    }: {
      payload: DegreeRequirementUpsert
      id?: number
    }) => upsertAdminRequirement(payload, id),
    onSuccess: () => {
      toast.success("Requirement saved")
      invalidate()
    },
    onError,
  })
  const deleteRequirement = useMutation({
    mutationFn: deleteAdminRequirement,
    onSuccess: () => {
      toast.success("Requirement deleted")
      invalidate()
    },
    onError,
  })
  const upsertSpecial = useMutation({
    mutationFn: ({
      payload,
      id,
    }: {
      payload: DegreeSpecialRequirementUpsert
      id?: number
    }) => upsertAdminSpecial(payload, id),
    onSuccess: () => {
      toast.success("Pool saved")
      invalidate()
    },
    onError,
  })
  const deleteSpecial = useMutation({
    mutationFn: deleteAdminSpecial,
    onSuccess: () => {
      toast.success("Pool deleted")
      invalidate()
    },
    onError,
  })

  return {
    createYear,
    deleteYear,
    createProgram,
    deleteProgram,
    upsertRequirement,
    deleteRequirement,
    upsertSpecial,
    deleteSpecial,
  }
}

function RequirementsTable({
  requirements,
  isLoading,
  onEdit,
  onDelete,
}: {
  requirements: DegreeRequirementAdmin[]
  isLoading: boolean
  onEdit: (requirement: DegreeRequirementAdmin) => void
  onDelete: (id: number) => void
}) {
  if (isLoading)
    return <p className="text-body text-muted-foreground">Loading…</p>
  if (requirements.length === 0) {
    return (
      <p className="text-body text-muted-foreground">
        No courses yet. Add one above.
      </p>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-16">#</TableHead>
          <TableHead>Code</TableHead>
          <TableHead>Name</TableHead>
          <TableHead className="w-20">Credits</TableHead>
          <TableHead className="w-20">Min grade</TableHead>
          <TableHead className="w-28" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {requirements.map((req) => (
          <TableRow key={req.id}>
            <TableCell>{req.position}</TableCell>
            <TableCell className="font-medium">{req.course_code}</TableCell>
            <TableCell>{req.course_name ?? ""}</TableCell>
            <TableCell>{req.credits_need}</TableCell>
            <TableCell>{req.min_grade}</TableCell>
            <TableCell className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => onEdit(req)}>
                <PencilIcon aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={() => {
                  if (confirm(`Delete ${req.course_code}?`)) onDelete(req.id)
                }}
              >
                <Trash2Icon aria-hidden />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function SpecialPoolsTable({
  onEdit,
  onDelete,
}: {
  onEdit: (special: DegreeSpecialRequirementAdmin) => void
  onDelete: (id: number) => void
}) {
  const specials = useQuery(adminDegreeAuditSpecialQueryOptions())

  if (specials.isLoading)
    return <p className="text-body text-muted-foreground">Loading…</p>

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Key</TableHead>
          <TableHead>Values</TableHead>
          <TableHead className="w-28" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {(specials.data ?? []).map((special) => (
          <TableRow key={special.id}>
            <TableCell className="font-medium">{special.key}</TableCell>
            <TableCell className="text-muted-foreground">
              {special.values.join(", ")}
            </TableCell>
            <TableCell className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => onEdit(special)}>
                <PencilIcon aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={() => {
                  if (confirm(`Delete pool ${special.key}?`))
                    onDelete(special.id)
                }}
              >
                <Trash2Icon aria-hidden />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function YearDialog({
  years,
  onClose,
  onCreated,
}: {
  years: string[]
  onClose: () => void
  onCreated: (year: string) => void
}) {
  const { createYear } = useAdminMutations()
  const [value, setValue] = useState("")
  const [copyFrom, setCopyFrom] = useState("")

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add admission year</DialogTitle>
          <DialogDescription>
            Enter a year, optionally copy every major from a previous year.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field>
            <FieldLabel>Year</FieldLabel>
            <Input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="2026"
            />
          </Field>
          <Field>
            <FieldLabel>Copy from (optional)</FieldLabel>
            <NativeSelect
              value={copyFrom}
              onChange={(e) => setCopyFrom(e.target.value)}
            >
              <NativeSelectOption value="">
                Nothing (empty year)
              </NativeSelectOption>
              {years.map((y) => (
                <NativeSelectOption key={y} value={y}>
                  {y}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!value.trim() || createYear.isPending}
            onClick={() =>
              createYear.mutate(
                { year: value.trim(), copy_from: copyFrom || null },
                { onSuccess: () => onCreated(value.trim()) }
              )
            }
          >
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ProgramDialog({
  defaultType,
  defaultYear,
  years,
  majors,
  minors,
  onClose,
  onCreated,
}: {
  defaultType: ProgramType
  defaultYear: string
  years: string[]
  majors: string[]
  minors: string[]
  onClose: () => void
  onCreated: (program: {
    program_type: string
    program_name: string
    year: string | null
  }) => void
}) {
  const { createProgram } = useAdminMutations()
  const [type, setType] = useState<ProgramType>(defaultType)
  const [name, setName] = useState("")
  const [year, setYear] = useState(defaultYear)
  const [copyFromProgram, setCopyFromProgram] = useState("")

  const sourcePrograms = type === "major" ? majors : minors

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add program</DialogTitle>
          <DialogDescription>
            Create an empty major or minor, or copy an existing one.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field>
            <FieldLabel>Type</FieldLabel>
            <NativeSelect
              value={type}
              onChange={(e) => setType(toProgramType(e.target.value))}
            >
              <NativeSelectOption value="major">Major</NativeSelectOption>
              <NativeSelectOption value="minor">Minor</NativeSelectOption>
            </NativeSelect>
          </Field>
          {type === "major" && (
            <Field>
              <FieldLabel>Year</FieldLabel>
              <NativeSelect
                value={year}
                onChange={(e) => setYear(e.target.value)}
              >
                {years.map((y) => (
                  <NativeSelectOption key={y} value={y}>
                    {y}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field>
            <FieldLabel>Name</FieldLabel>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Physics"
            />
          </Field>
          <Field>
            <FieldLabel>Copy from (optional)</FieldLabel>
            <NativeSelect
              value={copyFromProgram}
              onChange={(e) => setCopyFromProgram(e.target.value)}
            >
              <NativeSelectOption value="">Nothing (empty)</NativeSelectOption>
              {sourcePrograms.map((p) => (
                <NativeSelectOption key={p} value={p}>
                  {p}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={
              !name.trim() ||
              (type === "major" && !year) ||
              createProgram.isPending
            }
            onClick={() =>
              createProgram.mutate(
                {
                  program_type: type,
                  program_name: name.trim(),
                  year: type === "major" ? year : null,
                  copy_from_program: copyFromProgram || null,
                  copy_from_year: type === "major" ? year : null,
                },
                {
                  onSuccess: () =>
                    onCreated({
                      program_type: type,
                      program_name: name.trim(),
                      year: type === "major" ? year : null,
                    }),
                }
              )
            }
          >
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RequirementDialog({
  programType,
  programName,
  year,
  requirement,
  nextPosition,
  onClose,
}: {
  programType: ProgramType
  programName: string
  year: string | null
  requirement?: DegreeRequirementAdmin
  nextPosition: number
  onClose: () => void
}) {
  const { upsertRequirement } = useAdminMutations()
  const isEdit = requirement != null

  const [courseId, setCourseId] = useState(requirement?.course_id ?? "")
  const [courseCode, setCourseCode] = useState(requirement?.course_code ?? "")
  const [courseName, setCourseName] = useState(requirement?.course_name ?? "")
  const [credits, setCredits] = useState(String(requirement?.credits_need ?? 0))
  const [minGrade, setMinGrade] = useState(requirement?.min_grade ?? "D")
  const [comments, setComments] = useState(requirement?.comments ?? "")
  const [position, setPosition] = useState(
    String(requirement?.position ?? nextPosition)
  )
  const [rawOptions, setRawOptions] = useState(
    arrayToLines(requirement?.raw_options ?? [])
  )
  const [rawMustHaves, setRawMustHaves] = useState(
    arrayToLines(requirement?.raw_must_haves ?? [])
  )
  const [mustHaveGrades, setMustHaveGrades] = useState(
    arrayToLines(requirement?.must_have_grades ?? [])
  )
  const [rawExcepts, setRawExcepts] = useState(
    arrayToLines(requirement?.raw_excepts ?? [])
  )

  const buildPayload = (): DegreeRequirementUpsert => ({
    program_type: programType,
    program_name: programName,
    year,
    position: Number(position) || 0,
    course_id: courseId.trim() || null,
    course_code: courseCode.trim(),
    course_name: courseName.trim() || null,
    credits_need: Number(credits) || 0,
    min_grade: minGrade.trim() || "D",
    comments: comments.trim() || null,
    options: requirement?.options ?? [],
    must_haves: requirement?.must_haves ?? [],
    must_have_grades: linesToArray(mustHaveGrades),
    excepts: requirement?.excepts ?? [],
    raw_options: linesToArray(rawOptions),
    raw_must_haves: linesToArray(rawMustHaves),
    raw_excepts: linesToArray(rawExcepts),
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit course" : "Add course"}</DialogTitle>
          <DialogDescription>
            {programName} · {programType === "major" ? year : "minor"}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel>Code</FieldLabel>
            <Input
              value={courseCode}
              onChange={(e) => setCourseCode(e.target.value)}
              placeholder="PHYS 161"
            />
          </Field>
          <Field>
            <FieldLabel>Course id (order)</FieldLabel>
            <Input
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              placeholder="1.0"
            />
          </Field>
          <Field className="col-span-2">
            <FieldLabel>Name</FieldLabel>
            <Input
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel>Credits</FieldLabel>
            <Input
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
              inputMode="decimal"
            />
          </Field>
          <Field>
            <FieldLabel>Min grade</FieldLabel>
            <Input
              value={minGrade}
              onChange={(e) => setMinGrade(e.target.value)}
              placeholder="D"
            />
          </Field>
          <Field>
            <FieldLabel>Position</FieldLabel>
            <Input
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              inputMode="numeric"
            />
          </Field>
          <Field>
            <FieldLabel>Comments</FieldLabel>
            <Input
              value={comments}
              onChange={(e) => setComments(e.target.value)}
            />
          </Field>
          <Field className="col-span-2">
            <FieldLabel>
              Options (course code, pool key, or wildcard e.g. ANY X99 — one per
              line)
            </FieldLabel>
            <Textarea
              value={rawOptions}
              onChange={(e) => setRawOptions(e.target.value)}
              rows={3}
            />
          </Field>
          <Field className="col-span-2">
            <FieldLabel>Must haves (one per line)</FieldLabel>
            <Textarea
              value={rawMustHaves}
              onChange={(e) => setRawMustHaves(e.target.value)}
              rows={2}
            />
          </Field>
          <Field className="col-span-2">
            <FieldLabel>Must-have grades (one per line)</FieldLabel>
            <Textarea
              value={mustHaveGrades}
              onChange={(e) => setMustHaveGrades(e.target.value)}
              rows={2}
            />
          </Field>
          <Field className="col-span-2">
            <FieldLabel>Excepts (one per line)</FieldLabel>
            <Textarea
              value={rawExcepts}
              onChange={(e) => setRawExcepts(e.target.value)}
              rows={2}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!courseCode.trim() || upsertRequirement.isPending}
            onClick={() =>
              upsertRequirement.mutate(
                { payload: buildPayload(), id: requirement?.id },
                { onSuccess: onClose }
              )
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SpecialDialog({
  special,
  onClose,
}: {
  special?: DegreeSpecialRequirementAdmin
  onClose: () => void
}) {
  const { upsertSpecial } = useAdminMutations()
  const [key, setKey] = useState(special?.key ?? "")
  const [values, setValues] = useState(arrayToLines(special?.values ?? []))

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{special ? "Edit pool" : "Add pool"}</DialogTitle>
          <DialogDescription>
            A named pool of course codes/patterns.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field>
            <FieldLabel>Key</FieldLabel>
            <Input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="SOCELECTIVE"
            />
          </Field>
          <Field>
            <FieldLabel>Values (one per line)</FieldLabel>
            <Textarea
              value={values}
              onChange={(e) => setValues(e.target.value)}
              rows={8}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!key.trim() || upsertSpecial.isPending}
            onClick={() =>
              upsertSpecial.mutate(
                {
                  payload: {
                    key: key.trim(),
                    year: special?.year ?? null,
                    values: linesToArray(values),
                  },
                  id: special?.id,
                },
                { onSuccess: onClose }
              )
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
