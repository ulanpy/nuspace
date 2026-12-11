import type { PageVisibilityValue } from "@/lib/pages/types"

/**
 * The `my` host's own words, which no handle may be. Mirrors
 * `backend/modules/shared/handle.py`. A handle must also pass the slug rules
 * (`lib/slug.ts`), reserved slugs included.
 */
export const ACCOUNT_RESERVED_WORDS: readonly string[] = [
  "account",
  "admin",
  "create",
  "discover",
  "edit",
  "me",
  "my",
  "nuspace",
  "p",
  "pages",
  "people",
  "profile",
  "settings",
  "t",
  "u",
]

export const MAX_BIO = 500
export const MAX_LINKS = 10

/**
 * Who reads a Profile at each tier, in the words Profile Settings uses.
 */
export const PROFILE_VISIBILITY_COPY: Record<PageVisibilityValue, string> = {
  public: "Visible to everyone.",
  internal: "Visible to signed-in NU members.",
  private: "Hidden from People and returns 404 at your Profile URL.",
}

/**
 * The placeholder entity id a profile picture or banner upload names. Mirrors
 * `PROFILE_MEDIA_ENTITY_ID` in the backend: a `sub` is not a bigint.
 */
export const PROFILE_MEDIA_ENTITY_ID = 0

/** The orders the People directory offers; the first is the default. */
export const PEOPLE_SORT_OPTIONS = [
  { value: "name", label: "Name A–Z" },
  { value: "newest", label: "Newest members" },
] as const satisfies readonly { value: "name" | "newest"; label: string }[]

export const PEOPLE_SORT_VALUES = ["name", "newest"] as const
export const DEFAULT_PEOPLE_SORT = "name" as const
