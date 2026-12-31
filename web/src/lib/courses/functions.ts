import {
  queryOptions,
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { api, unwrap, ApiError } from "@/api/client"
import { qk } from "@/api/query-keys"
import type {
  AuditResponse,
  CourseItemDraft,
  RegisteredCourse,
  TemplateUpdate,
  TransferCreditMapping,
  ScheduleItem,
  StudentSchedule,
  CourseItem,
  TemplateCreate,
} from "./types"

/**
 * The student's registered courses, each with its graded items.
 *
 * Populated by syncing with the registrar rather than by hand, so an empty list
 * means "not synced yet" far more often than "no courses".
 */
export function registeredCoursesQueryOptions() {
  return queryOptions({
    queryKey: qk.courses.registered(),
    queryFn: () => unwrap(api.GET("/registered_courses")),
  })
}

/**
 * Terms the planner can build against, newest first.
 *
 * The current term is whatever this returns — Fall 2026 is `825` today, and it
 * changes every semester. Nothing may hardcode that value: a literal term id
 * works until the registrar rolls over and then silently searches an empty
 * catalog, which looks like "no courses found" rather than like a bug.
 */
export function semestersQueryOptions() {
  return queryOptions({
    queryKey: qk.courses.semesters(),
    queryFn: () => unwrap(api.GET("/planner/semesters")),
    // Terms roll over once a semester; no reason to refetch within a session.
    staleTime: Infinity,
  })
}

/** The weekly timetable, used for professor names and the schedule view. */
export function scheduleQueryOptions() {
  return queryOptions({
    queryKey: qk.courses.schedule(),
    queryFn: () => unwrap(api.GET("/registered_courses/schedule")),
  })
}

export function useGoogleScheduleExport() {
  return useMutation({
    mutationFn: () => unwrap(api.POST("/registered_courses/schedule/google")),
  })
}

export async function downloadScheduleIcs(): Promise<void> {
  const text = await unwrap(
    api.GET("/registered_courses/schedule/ics", { parseAs: "text" })
  )
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/calendar;charset=utf-8" })
  )
  const link = document.createElement("a")
  link.href = url
  link.download = "schedule.ics"
  link.click()
  URL.revokeObjectURL(url)
}

/**
 * Every item mutation invalidates the whole registered-courses query.
 *
 * Items only ever appear nested inside a course, and editing one changes the
 * course score, the semester GPA and the projection all at once — there is no
 * smaller unit worth patching by hand.
 */
function refreshCourses(client: QueryClient) {
  return client.invalidateQueries({ queryKey: qk.courses.registered() })
}

/**
 * A registrar import changes both the course list and the latest-synced term
 * used to choose My Courses' default term. Keep the schedule query fresh too;
 * item edits only touch the former and should not refetch it.
 */
function refreshAfterRegistrarSync(client: QueryClient) {
  return Promise.all([
    refreshCourses(client),
    client.invalidateQueries({ queryKey: qk.courses.schedule() }),
  ])
}

export function useAddCourseItem() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: (body: CourseItemDraft & { student_course_id: number }) =>
      unwrap(api.POST("/course_items", { body })),
    onSuccess: () => refreshCourses(client),
  })
}

export function useUpdateCourseItem() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: ({ itemId, ...body }: CourseItemDraft & { itemId: number }) =>
      unwrap(
        api.PATCH("/course_items/{item_id}", {
          params: { path: { item_id: itemId } },
          body,
        })
      ),
    onSuccess: () => refreshCourses(client),
  })
}

export function useDeleteCourseItem() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: (itemId: number) =>
      unwrap<void>(
        api.DELETE("/course_items/{item_id}", {
          params: { path: { item_id: itemId } },
        })
      ),
    onSuccess: () => refreshCourses(client),
  })
}

export function fetchCourseInfoPage(params: {
  page: number
  size: number
  keyword?: string
  sort?: "code" | "title"
}) {
  return unwrap(
    api.GET("/course-info/catalog", {
      params: { query: params },
    })
  )
}

export function templatesQueryOptions(courseId: number, page = 1, size = 20) {
  return queryOptions({
    queryKey: [...qk.courses.templates(courseId), page, size] as const,
    queryFn: () =>
      unwrap(
        api.GET("/templates", {
          params: { query: { course_id: courseId, page, size } },
        })
      ),
  })
}

export function useShareCourseTemplate() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: async ({
      course,
      studentSub,
    }: {
      course: RegisteredCourse
      studentSub: string
    }) => {
      const items = templateItemsFromCourse(course)
      const listed = await unwrap(
        api.GET("/templates", {
          params: {
            query: { course_id: course.course.id, page: 1, size: 100 },
          },
        })
      )
      const mine = listed.templates.find(
        (entry) => entry.template.student_sub === studentSub
      )

      if (mine) {
        const body: TemplateUpdate = {
          template_items: items.map((item) => ({
            item_name: item?.item_name ?? "",
            total_weight_pct: item?.total_weight_pct ?? 0,
          })),
        }
        return unwrap(
          api.PATCH("/templates/{template_id}", {
            params: { path: { template_id: mine.template.id } },
            body,
          })
        )
      }

      return unwrap(
        api.POST("/templates", {
          body: {
            course_id: course.course.id,
            student_sub: "me",
            template_items: items,
          },
        })
      )
    },
    onSuccess: async (_result, { course }) => {
      await client.invalidateQueries({
        queryKey: qk.courses.templates(course.course.id),
      })
    },
  })
}

export function useImportCourseTemplate() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: ({
      templateId,
      studentCourseId,
    }: {
      templateId: number
      studentCourseId: number
    }) =>
      unwrap(
        api.POST("/templates/{template_id}/import", {
          params: {
            path: { template_id: templateId },
            query: { student_course_id: studentCourseId },
          },
        })
      ),
    onSuccess: () => refreshCourses(client),
  })
}

export function registrarSyncTermsQueryOptions() {
  return queryOptions({
    queryKey: qk.courses.syncTerms(),
    queryFn: () => unwrap(api.GET("/registered_courses/sync/terms")),
  })
}

/**
 * Sync registered courses straight from the registrar.
 *
 * The password is sent for this one request and nothing else: it is used to log
 * in to the registrar and is never stored, logged or cached server-side. It
 * must never be persisted client-side either — no localStorage, no form
 * autofill of a saved value, no retry that replays it later.
 */
export function useRegistrarSync() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: (body: { password: string; term_id: string }) =>
      unwrap(
        api.POST("/registered_courses/sync", {
          body: { ...body, schedule_view: "auto" },
        })
      ),
    onSuccess: () => refreshAfterRegistrarSync(client),
  })
}

/**
 * Sync from a personal-schedule PDF the student downloads themselves.
 *
 * The alternative for anyone unwilling to type their registrar password into
 * something that isn't the registrar — a reasonable instinct, and one worth
 * accommodating even though the password never leaves the request.
 */
export function useRegistrarPdfSync() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: async ({ file, termId }: { file: File; termId: string }) =>
      unwrap(
        api.POST("/registered_courses/sync/pdf", {
          body: { pdf_file: await toBase64(file), term_id: termId },
        })
      ),
    onSuccess: () => refreshAfterRegistrarSync(client),
  })
}

/** The API wants the PDF base64-encoded, without the data-URL prefix. */
async function toBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)

  let binary = ""
  // Chunked because String.fromCharCode(...bytes) blows the argument limit on
  // a file of any real size.
  const CHUNK = 0x8000
  for (let index = 0; index < bytes.length; index += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(index, index + CHUNK))
  }

  return btoa(binary)
}

/** Admission years, majors and minors the audit can run against. */
export function auditCatalogQueryOptions() {
  return queryOptions({
    queryKey: qk.courses.degreeAudit(),
    queryFn: () => unwrap(api.GET("/degree-audit/catalog")),
    // Requirement CSVs ship with the backend; they change once a year at most.
    staleTime: Infinity,
  })
}

/**
 * The last audit this student ran, if any.
 *
 * An audit is expensive — it pulls a transcript from the registrar — so the
 * result is cached server-side and shown on arrival rather than making the
 * student re-enter their password to see what they already computed.
 */
export function cachedAuditQueryOptions(
  year?: string,
  majors: string[] = [],
  minors: string[] = []
) {
  return queryOptions({
    queryKey: [...qk.courses.degreeAudit(), "result", year, majors, minors] as const,
    queryFn: async () => {
      const params = new URLSearchParams()
      if (year) params.set("year", year)
      for (const major of majors) params.append("majors", major)
      for (const minor of minors) params.append("minors", minor)
      return await degreeAuditRequest<AuditResponse | null>(
        `/degree-audit/result?${params.toString()}`
      )
    },
  })
}

export function degreeRequirementsQueryOptions(
  year: string,
  name: string,
  type: string
) {
  return queryOptions({
    queryKey: qk.courses.requirements(year, name, type),
    queryFn: () =>
      unwrap(
        api.GET("/degree-audit/requirements", {
          params: { query: { year, name, type } },
        })
      ),
    enabled: year.length > 0 && name.length > 0,
    staleTime: Infinity,
  })
}

export interface AuditSelection {
  year: string
  majors: string[]
  minors: string[]
}

export type DegreeAuditJobStatus = "queued" | "running" | "succeeded" | "failed"

export interface DegreeAuditJob {
  id: string
  status: DegreeAuditJobStatus
  source: string
  created_at: string
  started_at?: string | null
  finished_at?: string | null
  error?: string | null
}

const JOB_POLL_MAX_MS = 15 * 60 * 1000
const JOB_POLL_INITIAL_MS = 1000
const JOB_POLL_MAX_DELAY_MS = 3000

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function degreeAuditRequest<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: "include",
    headers,
  })
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  if (!response.ok) throw new ApiError(response.status, body)
  // Fetch responses are validated by the caller's shape / backend contract.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return body as T
}

function jobFailure(job: DegreeAuditJob): ApiError {
  const code = job.error ?? "degree_audit_job_failed"
  if (code === "invalid_transcript_pdf") return new ApiError(422, code)
  if (code === "job_timeout") return new ApiError(504, code)
  if (code === "enqueue_failed") return new ApiError(503, code)
  if (code === "input_unavailable" || code === "invalid_job_input") {
    return new ApiError(500, code)
  }
  return new ApiError(502, code)
}

async function waitForDegreeAuditJob(
  jobId: string,
  onJobStatus?: (job: DegreeAuditJob) => void
): Promise<AuditResponse> {
  const startedAt = Date.now()
  let delay = JOB_POLL_INITIAL_MS
  while (Date.now() - startedAt < JOB_POLL_MAX_MS) {
    const job = await degreeAuditRequest<DegreeAuditJob>(
      `/degree-audit/jobs/${encodeURIComponent(jobId)}`
    )
    onJobStatus?.(job)
    if (job.status === "succeeded") {
      return await degreeAuditRequest<AuditResponse>(
        `/degree-audit/jobs/${encodeURIComponent(jobId)}/result`
      )
    }
    if (job.status === "failed") throw jobFailure(job)
    await sleep(delay)
    delay = Math.min(delay + 500, JOB_POLL_MAX_DELAY_MS)
  }
  throw new ApiError(504, "degree_audit_job_timed_out")
}

async function submitDegreeAuditJob(
  path: string,
  body: Record<string, unknown>,
  onJobStatus?: (job: DegreeAuditJob) => void
): Promise<AuditResponse> {
  const job = await degreeAuditRequest<DegreeAuditJob>(path, {
    method: "POST",
    body: JSON.stringify(body),
  })
  onJobStatus?.(job)
  return waitForDegreeAuditJob(job.id, onJobStatus)
}

export function useRegistrarAudit(
  onJobStatus?: (job: DegreeAuditJob) => void
) {
  const client = useQueryClient()

  return useMutation({
    // The variables contain a registrar password. Remove the mutation from the
    // cache as soon as its observer goes away instead of retaining it for the
    // default mutation GC window.
    gcTime: 0,
    mutationFn: ({
      password,
      tcMappings = [],
      ...selection
    }: AuditSelection & {
      password: string
      tcMappings?: TransferCreditMapping[]
    }) =>
      submitDegreeAuditJob(
        "/degree-audit/jobs/registrar",
        {
          ...selection,
          // `username` is required by the schema but the backend derives it.
          username: "",
          password,
          tc_mappings: tcMappings,
        },
        onJobStatus
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: qk.courses.degreeAudit() }),
  })
}

export function useTranscriptAudit(
  onJobStatus?: (job: DegreeAuditJob) => void
) {
  const client = useQueryClient()

  return useMutation({
    // The PDF is sensitive transcript data and must not outlive this route.
    gcTime: 0,
    mutationFn: async ({
      file,
      tcMappings = [],
      ...selection
    }: AuditSelection & {
      file: File
      tcMappings?: TransferCreditMapping[]
    }) =>
      submitDegreeAuditJob(
        "/degree-audit/jobs/pdf",
        {
          ...selection,
          pdf_file: await toBase64(file),
          tc_mappings: tcMappings,
        },
        onJobStatus
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: qk.courses.degreeAudit() }),
  })
}

export interface SelectableCourse {
  id: number
}

/**
 * Resolve URL-backed course state against the latest server response.
 *
 * A registrar sync can remove a course while its id is still in browser
 * history. Falling back here keeps every consumer on the same deterministic
 * rule and avoids rendering an empty workspace beside a non-empty list.
 */
export function selectedCourseId(
  courses: readonly SelectableCourse[],
  requestedId: number | undefined
): number | null {
  if (
    requestedId !== undefined &&
    courses.some((course) => course.id === requestedId)
  ) {
    return requestedId
  }

  return courses[0]?.id ?? null
}

/**
 * A message safe to put on screen for a failed registrar operation.
 *
 * Never renders the server's `detail` for a 5xx. FastAPI runs with `debug=True`
 * locally, which puts the entire Python traceback in the response body — that
 * once ended up printed across the page in place of an error message. Even in
 * production a 5xx detail is an internal description written for developers,
 * not something a student can act on.
 *
 * 4xx details are different: those are deliberate, written for the caller, and
 * worth showing.
 */
export function registrarErrorMessage(error: unknown, action: string): string {
  if (!(error instanceof ApiError)) {
    return `Something went wrong while ${action}. Try again.`
  }

  if (error.status === 401 || error.status === 403) {
    return "The registrar rejected that username or password. Check them and try again."
  }

  const detail = typeof error.detail === "string" ? error.detail : null
  if (detail === "invalid_transcript_pdf") {
    return "That file couldn't be read as an unofficial transcript PDF. Download a fresh one and try again."
  }
  if (detail === "job_timeout") {
    return `The audit took longer than expected while ${action}. Try again in a few minutes.`
  }

  if (error.status === 502 || error.status === 504) {
    // Deliberately does not mention the password: this is the path taken when
    // the registrar is unreachable or its sign-in page changed, and sending
    // someone to reset a working password wastes their time.
    return `Couldn't reach the registrar while ${action}. Your password is not the problem. Try again in a few minutes.`
  }

  if (error.status >= 500) {
    return `Something went wrong while ${action}. Your credentials are fine. Try again in a few minutes.`
  }

  return error.message
}

export interface ScheduleDay {
  label: string
  items: ScheduleItem[]
}

const DAY_LABELS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

function minutes(item: ScheduleItem): number {
  return item.time.start.hh * 60 + item.time.start.mm
}

function identity(item: ScheduleItem): string {
  return [
    item.course_code,
    item.label,
    item.title,
    item.teacher,
    item.cab,
    item.time.start.hh,
    item.time.start.mm,
    item.time.end.hh,
    item.time.end.mm,
  ].join("|")
}

export function scheduleDays(schedule: StudentSchedule): ScheduleDay[] {
  return DAY_LABELS.map((label, index) => {
    const unique = new Map<string, ScheduleItem>()
    for (const item of schedule.schedule.data[index] ?? []) {
      unique.set(identity(item), item)
    }
    return {
      label,
      items: [...unique.values()].sort((a, b) => minutes(a) - minutes(b)),
    }
  })
}

export function formatScheduleTime(item: ScheduleItem): string {
  const format = ({ hh, mm }: { hh: number; mm: number }) =>
    `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`
  return `${format(item.time.start)}–${format(item.time.end)}`
}

const TERM_SEASONS: Record<string, string> = {
  FA: "Fall",
  FALL: "Fall",
  SP: "Spring",
  SPRING: "Spring",
  SU: "Summer",
  SUMMER: "Summer",
  WI: "Winter",
  WINTER: "Winter",
}

/**
 * A term as people read it: "Fall 2026".
 *
 * Accepts the shapes the API and the registrar produce ("FA2026", "FALL 2026",
 * "2026 Fall", "fall 2026") and returns anything it does not recognise
 * trimmed but otherwise untouched. Display only: send and key on the raw value.
 */
export function formatTerm(term: string | null | undefined): string {
  const raw = (term ?? "").trim()
  const match =
    /^([A-Za-z]+)\s*[-–]?\s*(\d{4})$/.exec(raw) ??
    /^(\d{4})\s*[-–]?\s*([A-Za-z]+)$/.exec(raw)
  if (!match) return raw
  const [first, second] = match.slice(1)
  const [season, year] = /^\d/.test(first) ? [second, first] : [first, second]
  const name = TERM_SEASONS[season.toUpperCase()]
  return name ? `${name} ${year}` : raw
}

/** The term fields a registered course carries, for grouping without the API type. */
interface TermScopedCourse {
  course: {
    catalog_term_id: string | null
    term: string | null
  }
}

export interface RegisteredTermGroup<T extends TermScopedCourse> {
  /** The catalog term id, or a stable synthetic key for older rows without one. */
  value: string
  label: string
  courses: T[]
}

const UNASSIGNED_TERM = "__unassigned__"

function normalizedTermLabel(term: string | null): string {
  return formatTerm(term).trim().toLocaleLowerCase("en")
}

function termGroupOrder(value: string): number {
  if (/^\d+$/.test(value)) return 0
  return value === UNASSIGNED_TERM ? 2 : 1
}

/**
 * Group registered courses by term, newest first.
 *
 * A registrar sync is term-scoped: importing Spring adds Spring but preserves
 * Fall for its history. My Courses still has to show one term at a time, so old
 * courses do not leak into the current GPA. Older rows without a catalog term
 * id are matched by their label when possible and otherwise kept in an
 * "Other courses" group rather than disappearing.
 */
export function groupRegisteredCoursesByTerm<T extends TermScopedCourse>(
  courses: readonly T[]
): RegisteredTermGroup<T>[] {
  const idByLabel = new Map<string, string>()
  for (const registered of courses) {
    const label = normalizedTermLabel(registered.course.term)
    if (registered.course.catalog_term_id && label) {
      idByLabel.set(label, registered.course.catalog_term_id)
    }
  }

  const groups = new Map<string, RegisteredTermGroup<T>>()
  for (const registered of courses) {
    const label = normalizedTermLabel(registered.course.term)
    const value =
      registered.course.catalog_term_id ??
      idByLabel.get(label) ??
      (label ? `label:${label}` : UNASSIGNED_TERM)
    const group = groups.get(value)
    if (group) {
      group.courses.push(registered)
    } else {
      groups.set(value, {
        value,
        label:
          formatTerm(registered.course.term) ||
          (registered.course.catalog_term_id
            ? `Term ${registered.course.catalog_term_id}`
            : "Other courses"),
        courses: [registered],
      })
    }
  }

  return [...groups.values()].sort((left, right) => {
    const order = termGroupOrder(left.value) - termGroupOrder(right.value)
    if (order !== 0) return order
    if (termGroupOrder(left.value) === 0) {
      return Number(right.value) - Number(left.value)
    }
    return right.label.localeCompare(left.label)
  })
}

/**
 * The term My Courses opens on: an explicit URL choice while it still exists,
 * then the term of the latest registrar sync, then the newest term present.
 */
export function resolveRegisteredTerm<T extends TermScopedCourse>(
  groups: readonly RegisteredTermGroup<T>[],
  requested: string | undefined,
  lastSynced: string | null | undefined
): RegisteredTermGroup<T> | null {
  return (
    groups.find((group) => group.value === requested) ??
    groups.find((group) => group.value === lastSynced) ??
    groups[0] ??
    null
  )
}

interface TemplateCourse {
  items: readonly Pick<CourseItem, "item_name" | "total_weight_pct">[]
}

/**
 * A shared template deliberately carries only assignment names and weights.
 * Scores are personal academic data and never belong in a classmate-facing
 * template, even though they live beside these fields on a registered course.
 */
export function templateItemsFromCourse(
  course: TemplateCourse
): TemplateCreate["template_items"] {
  return course.items.map((item) => ({
    item_name: item.item_name,
    total_weight_pct: item.total_weight_pct,
  }))
}
