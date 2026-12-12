import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"
import { z } from "zod"

import { api, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import { useMediaUpload } from "@/hooks/use-media-upload"
import { hostOf, serviceByKey } from "@/lib/hosts"
import { slugSchema } from "@/lib/slug"
import type { Session } from "@/lib/user"
import {
  ACCOUNT_RESERVED_WORDS,
  MAX_BIO,
  MAX_LINKS,
  PROFILE_MEDIA_ENTITY_ID,
} from "./constants"
import type {
  ProfileMediaSlot,
  ProfileSort,
  ProfileSettings,
  ProfileSettingsUpdate,
} from "./types"

/**
 * A handle: the slug rules, reserved slugs included, plus the `my` host's
 * own words. The server's `validate_handle` is the same two checks.
 */
export function handleSchema() {
  return slugSchema().refine(
    (value) => !ACCOUNT_RESERVED_WORDS.includes(value),
    { message: "That handle is reserved" }
  )
}

export function isHttpUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0
    )
  } catch {
    return false
  }
}

export function profileBioSchema() {
  return z
    .string()
    .trim()
    .max(MAX_BIO, `Bio must be at most ${MAX_BIO} characters`)
}

export function profileLinkSchema() {
  return z.object({
    label: z
      .string()
      .trim()
      .min(1, "Link label is required")
      .max(60, "Link label must be at most 60 characters"),
    url: z
      .string()
      .trim()
      .max(500, "URL must be at most 500 characters")
      .refine(isHttpUrl, {
        message: "URL must start with http:// or https://",
      }),
  })
}

export function profileLinksSchema() {
  return z
    .array(profileLinkSchema())
    .max(MAX_LINKS, `Up to ${MAX_LINKS} links allowed`)
}

/**
 * Where a handle's Profile lives, on the `my` host of the environment the
 * viewer is in. An unknown host gets production's.
 */
export function profileAddress(handle: string, hostname: string): string {
  const environment = hostOf(hostname)?.environment ?? "production"
  return `${serviceByKey("my").hosts[environment]}/u/${handle}`
}

export function myProfileQueryOptions() {
  return queryOptions({
    queryKey: qk.profiles.mine(),
    queryFn: () => unwrap(api.GET("/me/profile")),
  })
}

/**
 * One page of the People directory.
 */
export function fetchProfiles(
  { keyword, sort }: { keyword?: string; sort?: ProfileSort },
  { page, size }: { page: number; size: number }
) {
  return unwrap(
    api.GET("/profiles", { params: { query: { page, size, keyword, sort } } })
  )
}

export function profileQueryOptions(handle: string) {
  return queryOptions({
    queryKey: qk.profiles.detail(handle),
    queryFn: () =>
      unwrap(api.GET("/profiles/{handle}", { params: { path: { handle } } })),
  })
}

function useSettleProfile() {
  const queryClient = useQueryClient()
  return (settings: ProfileSettings) => {
    queryClient.setQueryData(qk.profiles.mine(), settings)
    queryClient.setQueryData<Session | null>(qk.session(), (session) =>
      session
        ? {
            ...session,
            user: { ...session.user, handle: settings.handle },
          }
        : session
    )
    void queryClient.invalidateQueries({ queryKey: qk.profiles.details() })
    void queryClient.invalidateQueries({ queryKey: qk.profiles.all() })
    void queryClient.invalidateQueries({ queryKey: qk.search.all() })
    void queryClient.invalidateQueries({ queryKey: qk.session() })
  }
}

export function useUpdateProfileSettings() {
  const settle = useSettleProfile()
  return useMutation({
    mutationFn: (body: ProfileSettingsUpdate) =>
      unwrap(api.PATCH("/me/profile", { body })),
    onSuccess: settle,
  })
}

/** The upload format each slot is signed with. */
const SLOT_FORMATS = { picture: "profile", banner: "banner" } as const

/**
 * Upload a picture or banner: sign (ADR 0005), PUT to the bucket, then confirm,
 * which writes `users`.
 */
export function useUploadProfileMedia(slot: ProfileMediaSlot) {
  const settle = useSettleProfile()
  const { uploadMedia } = useMediaUpload()
  return useMutation({
    mutationFn: async (file: File) => {
      const [target] = await uploadMedia({
        entityType: "users",
        entityId: PROFILE_MEDIA_ENTITY_ID,
        items: [{ file, mediaFormat: SLOT_FORMATS[slot], mediaOrder: 0 }],
      })
      return unwrap(
        api.PUT("/me/profile/{slot}", {
          params: { path: { slot } },
          body: { filename: target.filename },
        })
      )
    },
    onSuccess: settle,
  })
}

export function useDeleteProfileMedia(slot: ProfileMediaSlot) {
  const settle = useSettleProfile()
  return useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE("/me/profile/{slot}", {
          params: { path: { slot } },
        })
      ),
    onSuccess: settle,
  })
}
