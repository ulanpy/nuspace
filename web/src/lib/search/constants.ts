import type { SearchKind } from "./types"

/** The search filters shown in the UI, in chip order. */
export const SEARCH_KINDS = [
  "page",
  "course",
  "event",
  "profile",
] as const satisfies readonly SearchKind[]

export type SearchFilter = (typeof SEARCH_KINDS)[number]

export const KIND_LABELS: Record<SearchKind, string> = {
  message: "Channel messages",
  page: "Pages",
  course: "Courses",
  event: "Events",
  profile: "Profiles",
}

/** Results per request; the backend's default too. */
export const PAGE_SIZE = 10

/** The front door's suggested terms, and where "I'm Feeling Lucky" goes with no term. */
export const SUGGESTED_TERMS = [
  "dormitory",
  "exchange programs",
  "MATH 251",
  "clubs",
] as const
