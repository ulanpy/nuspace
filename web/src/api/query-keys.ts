/**
 * Every query key in the app is built here.
 *
 * The previous app had 88 inline `queryKey:` literals with no shared
 * convention — ["campusCurrent","events"] next to ["grade-terms"] next to
 * ["sgotinish","list"] — which made targeted invalidation guesswork. Keys are
 * hierarchical: invalidating `qk.events.all()` clears every events query,
 * including lists and details.
 */
export const qk = {
  session: () => ["session"] as const,

  users: {
    all: () => ["users"] as const,
    detail: (slug: string) => ["users", "detail", slug] as const,
    eventNotifications: () => ["users", "event-notifications"] as const,
  },

  /**
   * Profile pages. `mine` is the viewer's own settings and design; `detail`
   * is a profile read by handle, under `details()` so a rename or a new tier
   * can drop every one of them without touching `mine`.
   */
  profiles: {
    all: () => ["profiles"] as const,
    mine: () => ["profiles", "mine"] as const,
    list: (filters: Record<string, unknown>) =>
      ["profiles", "list", filters] as const,
    details: () => ["profiles", "detail"] as const,
    detail: (handle: string) => ["profiles", "detail", handle] as const,
  },

  events: {
    all: () => ["events"] as const,
    list: (filters: Record<string, unknown>) =>
      ["events", "list", filters] as const,
    detail: (id: number) => ["events", "detail", id] as const,
  },

  pages: {
    all: () => ["pages"] as const,
    list: (filters: Record<string, unknown>) =>
      ["pages", "list", filters] as const,
    detail: (slug: string) => ["pages", "detail", slug] as const,
    /**
     * Every parameter the request carries has to be in the key.
     *
     * A key that omits one is the subtlest version of the stale-cache bug: the
     * table looks broken only for users who navigated in a particular order —
     * filter by role, go back, land on a cached unfiltered page. The backend
     * takes `role`, `visibility`, `sort`, `order` and `size` on this endpoint,
     * so all five are here.
     *
     * An object rather than six positional arguments, matching `pages.list` and
     * `events.list`. Build it in **one** place per call site (usually the
     * route's `search`, memoised): react-query hashes the key, and an object
     * literal rebuilt with its properties in a different order is a different
     * key.
     */
    mine: (filters: Record<string, unknown>) =>
      ["pages", "mine", filters] as const,
    savedAll: () => ["pages", "saved"] as const,
    saved: (filters: Record<string, unknown>) =>
      ["pages", "saved", filters] as const,
    /**
     * The page number is one of the filters, not a separate key segment, so
     * `invalidateQueries({ queryKey: qk.pages.all() })` after a removal still
     * refreshes every page the user could be looking at — `all()` is the
     * `["pages"]` prefix and never reads the filters — while a single page can
     * still be prefetched or refetched on its own.
     *
     * `excludeSub` changes which rows come back, so it belongs here too, and
     * so do `size`, `sort` and `order` for the same reason they do on `mine`.
     */
    admins: (slug: string, filters: Record<string, unknown>) =>
      ["pages", "admins", slug, filters] as const,
  },

  /**
   * The shareable admin-access link is a secret artifact, not page data — and
   * the backend issues a fresh token on every GET. Kept OUT of the `pages`
   * prefix so list/detail invalidations can never silently rotate the link the
   * user is currently looking at.
   */
  adminLink: {
    detail: (slug: string) => ["admin-link", slug] as const,
  },

  pageTemplates: {
    all: () => ["page-templates"] as const,
    list: () => ["page-templates", "list"] as const,
    detail: (slug: string) => ["page-templates", "detail", slug] as const,
  },

  courses: {
    all: () => ["courses"] as const,
    catalog: (filters: Record<string, unknown>) =>
      ["courses", "catalog", filters] as const,
    registered: () => ["courses", "registered"] as const,
    schedule: () => ["courses", "schedule"] as const,
    templates: (courseId: number) =>
      ["courses", "templates", courseId] as const,
    requirements: (year: string, name: string, type: string) =>
      ["courses", "degree-requirements", year, name, type] as const,
    semesters: () => ["courses", "semesters"] as const,
    scheduleSyncStatus: (term?: string) =>
      ["courses", "schedule-sync-status", term] as const,
    syncTerms: () => ["courses", "sync-terms"] as const,
    info: (code: string) => ["courses", "info", code] as const,
    infoCatalog: (filters: { keyword?: string; sort?: string }) =>
      ["courses", "info-catalog", filters] as const,
    degreeAudit: () => ["courses", "degree-audit"] as const,
    /** Admin degree-audit panel keys, under one prefix for subtree invalidation. */
    adminDegreeAudit: {
      all: () => ["courses", "degree-audit-admin"] as const,
      years: () => ["courses", "degree-audit-admin", "years"] as const,
      programs: () => ["courses", "degree-audit-admin", "programs"] as const,
      requirements: (
        programType: string,
        programName: string,
        year: string | null
      ) =>
        [
          "courses",
          "degree-audit-admin",
          "requirements",
          programType,
          programName,
          year ?? "",
        ] as const,
      special: () => ["courses", "degree-audit-admin", "special"] as const,
    },
    /**
     * One key per plan. A student can keep several schedule variants, and
     * caching them under a single key would show the previous plan's courses
     * for a frame after switching — the plans differ in exactly the data the
     * grid draws.
     */
    planner: (scheduleId?: number | null) =>
      ["courses", "planner", scheduleId ?? "default"] as const,
    /** The list of plans, without their courses. */
    plannerPlans: () => ["courses", "planner-plans"] as const,
  },

  search: {
    all: () => ["search"] as const,
    /** `q` and `kind` are the whole request; the offset is the page param. */
    results: (filters: Record<string, unknown>) =>
      ["search", "results", filters] as const,
    overview: (q: string, viewerSub: string | undefined) =>
      ["search", "overview", q, viewerSub] as const,
  },
} as const
