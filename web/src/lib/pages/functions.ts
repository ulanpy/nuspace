import {
  queryOptions,
  useMutation,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query"
import { toast } from "sonner"
import { api, ApiError, unwrap } from "@/api/client"
import { apiErrorMessage } from "@/api/errors"
import { qk } from "@/api/query-keys"
import type { Paginated } from "@/hooks/use-infinite-list"
import { pollForMedia } from "@/lib/media"
import { useMediaUpload, type UploadItem } from "@/hooks/use-media-upload"
import { assertValidImageBatch } from "@/lib/media"
import { saveWithMedia } from "@/lib/media"
import type { Profile } from "@/lib/profiles/types"
import type {
  AdminLink,
  AdminLinkAcceptResult,
  Page,
  PageAdminSort,
  PageCreate,
  PageListSort,
  PageOrder,
  PageOwnership,
  PageSort,
  PageUpdate,
  PageVisibilityValue,
  SavedPageSort,
  PageVoteValue,
} from "./types"
import { MAX_PAGES_PER_OWNER, PAGE_OWNERSHIP } from "./constants"
import { hostOf, serviceByKey } from "@/lib/hosts"

/**
 * One page of the public directory, for `useInfiniteList`.
 *
 * `GET /pages` and `GET /pages/mine` are two different questions with two
 * different answers, so they are two endpoints and two functions. They used to
 * be one endpoint with an `include_private` flag, and the flag is what broke:
 * one query meant two things, so every caller had to be trusted to pass the
 * right combination, and the My Pages "All" tab passed none at all.
 */
/**
 * The API's `sort` / `order` for a list's sort word. `undefined` means the
 * list's default order (the server applies it), which is what a keyword gets:
 * the server ranks by relevance and ignores `sort`.
 */
export function pageListSortParams(sort: PageListSort | undefined): {
  sort?: PageSort
  order?: PageOrder
} {
  switch (sort) {
    case "votes":
      return { sort: "vote_score", order: "desc" }
    case "updated":
      return { sort: "updated_at", order: "desc" }
    case "newest":
      return { sort: "created_at", order: "desc" }
    case "name":
      return { sort: "name", order: "asc" }
    default:
      return {}
  }
}

/** The Saved tab's `sort` param. */
export function savedPageSortParam(
  sort: PageListSort | undefined
): SavedPageSort | undefined {
  return sort === "name" ? "name" : sort === "saved" ? "saved_at" : undefined
}

export function fetchBrowsablePages(
  {
    keyword,
    hasContent,
    sort,
    order,
  }: {
    keyword?: string
    hasContent?: boolean
    sort?: PageSort
    order?: PageOrder
  },
  { page, size }: { page: number; size: number }
) {
  return unwrap(
    api.GET("/pages", {
      params: {
        query: {
          page,
          size,
          keyword,
          sort,
          order,
          ...(hasContent ? { has_content: true } : {}),
        },
      },
    })
  )
}

/** One page of the My Pages list: every page you own or administer. */
export function fetchMyPages(
  {
    keyword,
    role,
    visibility,
    sort,
    order,
    hasContent,
  }: {
    keyword?: string
    role?: PageOwnership
    visibility?: PageVisibilityValue[]
    sort?: PageSort
    order?: PageOrder
    hasContent?: boolean
  },
  { page, size }: { page: number; size: number }
) {
  return unwrap(
    api.GET("/pages/mine", {
      params: {
        query: {
          page,
          size,
          keyword,
          role,
          visibility,
          sort,
          order,
          ...(hasContent ? { has_content: true } : {}),
        },
      },
    })
  )
}

/** One page of the viewer's saved Pages (`GET /pages/saved`). */
export function fetchSavedPages(
  {
    keyword,
    visibility,
    sort,
  }: {
    keyword?: string
    visibility?: PageVisibilityValue[]
    sort?: SavedPageSort
  },
  { page, size }: { page: number; size: number }
) {
  return unwrap(
    api.GET("/pages/saved", {
      params: {
        query: {
          page,
          size,
          keyword,
          visibility,
          sort,
        },
      },
    })
  )
}

/**
 * Query options for the My Pages table, next to the fetch they call.
 *
 * Deleted in `b176a18` for having no callers, back when it was a third
 * encoding of the same question as `owner_sub=me`. It is back for a different
 * reason: it now carries the real filter and sort params, and the component
 * used to build a `queryKey` and a `queryFn` whose param lists had to be kept
 * in agreement by hand. `owner_sub` is not resurrected.
 */
export function myPagesQueryOptions({
  page,
  size,
  keyword,
  role,
  visibility,
  sort,
  order,
  hasContent,
}: {
  page: number
  size: number
  keyword?: string
  role?: PageOwnership
  visibility?: PageVisibilityValue[]
  sort?: PageSort
  order?: PageOrder
  hasContent?: boolean
}) {
  return queryOptions({
    queryKey: qk.pages.mine({
      page,
      size,
      keyword,
      role,
      visibility,
      sort,
      order,
      hasContent,
    }),
    queryFn: () =>
      fetchMyPages(
        { keyword, role, visibility, sort, order, hasContent },
        { page, size }
      ),
  })
}

export function pageTemplatesQueryOptions() {
  return queryOptions({
    queryKey: qk.pageTemplates.list(),
    queryFn: () => unwrap(api.GET("/page-templates")),
  })
}

export function pageTemplateQueryOptions(slug: string) {
  return queryOptions({
    queryKey: qk.pageTemplates.detail(slug),
    queryFn: () =>
      unwrap(
        api.GET("/page-templates/{slug}", {
          params: { path: { slug } },
        })
      ),
  })
}

/**
 * A Page's global address, `my.nuspace.kz/p/chess-club`, on the `my` host
 * of the environment `hostname` is in (production when it is in none).
 */
export function pageAddress(slug: string, hostname: string): string {
  const environment = hostOf(hostname)?.environment ?? "production"
  return `${serviceByKey("my").hosts[environment]}/p/${slug}`
}

/**
 * Candidate replacement slugs when a chosen Page slug collides (`<handle>-<slug>`
 * and `<slug>-2`).
 */
export function suggestAvailableSlugs(
  slug: string,
  ownerHandle: string | undefined,
  taken: ReadonlySet<string> = new Set(),
  reserved: readonly string[] = []
): string[] {
  const cleanSlug = slug.trim().toLowerCase()
  const cleanHandle = ownerHandle?.trim().toLowerCase()
  const candidates: string[] = []
  if (cleanSlug.length === 0) return candidates

  if (cleanHandle) {
    const prefix = `${cleanHandle}-`
    const withHandle = cleanSlug.startsWith(prefix)
      ? cleanSlug
      : `${prefix}${cleanSlug}`.slice(0, 50).replace(/-+$/, "")
    if (withHandle && withHandle !== cleanSlug) {
      candidates.push(withHandle)
    }
  }

  const suffix = `${cleanSlug.slice(0, 48).replace(/-+$/, "")}-2`
  if (suffix && suffix !== cleanSlug && !candidates.includes(suffix)) {
    candidates.push(suffix)
  }

  return candidates.filter(
    (candidate) => !taken.has(candidate) && !reserved.includes(candidate)
  )
}

/** Whether a Page's Puck document contains at least one block. */
export function hasNonEmptyContent(
  pageContent: Record<string, unknown> | null | undefined
): boolean {
  const content = pageContent?.content
  return Array.isArray(content) && content.length > 0
}

/**
 * Merge owned/administered and browsable Pages for `/create` Copy Existing,
 * deduplicating by `id` and dropping empty-design Pages.
 */
export function mergeUniqueNonEmptyPages(
  mine: readonly Page[],
  browsable: readonly Page[]
): Page[] {
  const seen = new Set<number>()
  const merged: Page[] = []
  for (const page of [...mine, ...browsable]) {
    if (seen.has(page.id) || !hasNonEmptyContent(page.page_content)) continue
    seen.add(page.id)
    merged.push(page)
  }
  return merged
}

function fetchPage(slug: string) {
  return unwrap(
    api.GET("/pages/{slug}", {
      params: { path: { slug } },
    })
  )
}

export function pageDetailQueryOptions(slug: string) {
  return queryOptions({
    queryKey: qk.pages.detail(slug),
    queryFn: () => fetchPage(slug),
  })
}

/**
 * Refreshes once the newly uploaded images exist server-side.
 *
 * Not awaited by the mutation, for the reasons in `lib/media/functions.ts`. The
 * readiness test counts: a page can be saved with a new banner and no new
 * profile picture, so waiting for "any media" would resolve immediately
 * against the profile picture it already had.
 */
function refreshWhenMediaLands(
  queryClient: QueryClient,
  slug: string,
  expected: number
) {
  void pollForMedia({
    fetch: () => fetchPage(slug),
    isReady: (page) => page.media.length >= expected,
  }).then(async (page) => {
    if (page) {
      await queryClient.invalidateQueries({ queryKey: qk.pages.all() })
    }
  })
}

/**
 * Profile picture and banner, in one list.
 *
 * Both are `entity_type: pages` and are told apart only by their format,
 * so the pairing has to survive all the way to the signed URL. `mediaOrder` is
 * per-format, hence the two independent counters.
 */
export function toPageUploadItems(
  profile: readonly File[],
  banner: readonly File[]
): UploadItem[] {
  return [
    ...profile.map((file, index) => ({
      file,
      mediaFormat: "profile" as const,
      mediaOrder: index,
    })),
    ...banner.map((file, index) => ({
      file,
      mediaFormat: "banner" as const,
      mediaOrder: index,
    })),
  ]
}

export function useCreatePage() {
  const queryClient = useQueryClient()
  const { uploadMedia } = useMediaUpload()

  return useMutation({
    mutationFn: async ({
      body,
      items,
    }: {
      body: PageCreate
      items: UploadItem[]
    }) => {
      return saveWithMedia({
        validate: () => {
          assertValidImageBatch(items.map((item) => item.file))
        },
        saveEntity: () => unwrap(api.POST("/pages", { body })),
        uploadMedia:
          items.length > 0
            ? async (page) => {
                const uploaded = await uploadMedia({
                  entityType: "pages",
                  entityId: page.id,
                  items,
                })
                return uploaded.length
              }
            : undefined,
      })
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: qk.pages.all() })
      await queryClient.invalidateQueries({ queryKey: qk.profiles.details() })
      if (result.successfulUploadCount > 0) {
        refreshWhenMediaLands(
          queryClient,
          result.entity.slug,
          result.successfulUploadCount
        )
      }
    },
  })
}

export function useUpdatePage() {
  const queryClient = useQueryClient()
  const { uploadMedia } = useMediaUpload()

  return useMutation({
    mutationFn: async ({
      slug,
      id,
      body,
      items,
    }: {
      slug: string
      id: number
      /** Removals from both zones ride along as `media_ids_to_delete`. */
      body: PageUpdate
      items: UploadItem[]
    }) => {
      return saveWithMedia({
        validate: () => {
          assertValidImageBatch(items.map((item) => item.file))
        },
        saveEntity: () =>
          unwrap(
            api.PATCH("/pages/{slug}", {
              params: { path: { slug } },
              body,
            })
          ),
        uploadMedia:
          items.length > 0
            ? async () => {
                const uploaded = await uploadMedia({
                  entityType: "pages",
                  entityId: id,
                  items,
                })
                return uploaded.length
              }
            : undefined,
      })
    },
    onSuccess: async (result, { slug }) => {
      await queryClient.invalidateQueries({ queryKey: qk.pages.all() })
      await queryClient.invalidateQueries({ queryKey: qk.profiles.details() })
      if (result.successfulUploadCount > 0) {
        // The slug may have been edited in the same request, so poll the
        // entity's current address from the PATCH response, not the stale one
        // the mutation was called with.
        const currentSlug = result.entity.slug ?? slug
        // Counted from what survived the PATCH, so images deleted in the same
        // request are not waited for on top of the ones being added.
        refreshWhenMediaLands(
          queryClient,
          currentSlug,
          result.entity.media.length + result.successfulUploadCount
        )
      }
    },
  })
}

/** One page of a page's admins. `excludeSub` drops the pinned "You" row. */
export async function fetchPageAdminsPage(
  slug: string,
  {
    page,
    size,
    excludeSub,
    sort,
    order,
  }: {
    page: number
    size: number
    excludeSub?: string
    sort?: PageAdminSort
    order?: PageOrder
  }
) {
  const response = await unwrap(
    api.GET("/pages/{slug}/admins", {
      params: {
        path: { slug },
        query: {
          page,
          size,
          exclude_sub: excludeSub,
          sort,
          order,
        },
      },
    })
  )

  // `items` is optional in the generated types only because the OpenAPI
  // generator cannot see `Field(default_factory=list)`. The backend always
  // sends a list, so normalise it here instead of at every call site.
  return { ...response, items: response.items ?? [] }
}

/**
 * Query options for a page's admins table, next to the fetch it calls.
 *
 * Same reason as `myPagesQueryOptions`: the component used to write the key and
 * the fetch out separately, and the only thing keeping the two param lists in
 * agreement was reading them side by side.
 */
export function pageAdminsQueryOptions({
  slug,
  page,
  size,
  excludeSub,
  sort,
  order,
}: {
  slug: string
  page: number
  size: number
  excludeSub?: string
  sort?: PageAdminSort
  order?: PageOrder
}) {
  return queryOptions({
    queryKey: qk.pages.admins(slug, { page, size, excludeSub, sort, order }),
    queryFn: () =>
      fetchPageAdminsPage(slug, { page, size, excludeSub, sort, order }),
  })
}

/**
 * Delete a page, then drop every cached row that mentioned it.
 *
 * A former comment here said "Admin only, per `PagePolicy` — the owner cannot
 * delete their own club." That was wrong on both counts: `policy.py`'s DELETE
 * branch and `utils.py:30-32` both grant the owner `can_delete`, and the
 * whole reason a page owner gets that flag is that they can delete their own
 * page. The behaviour was never gated on role and still is not; only the
 * comment was wrong.
 */
export function useDeletePage() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (slug: string) =>
      unwrap(
        api.DELETE("/pages/{slug}", {
          params: { path: { slug } },
        })
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.pages.all() })
      await queryClient.invalidateQueries({ queryKey: qk.profiles.details() })
    },
  })
}

export function pageAdminLinkQueryOptions(slug: string) {
  return queryOptions({
    queryKey: qk.adminLink.detail(slug),
    queryFn: () =>
      unwrap(
        api.GET("/pages/{slug}/admin-link", {
          params: { path: { slug } },
        })
      ),
    // The backend issues a fresh token per GET, so the value must never be
    // silently refetched after it has been shown to the user.
    staleTime: Infinity,
  })
}

/** Rotates the shareable admin-access link, invalidating the previous one. */
export function useRotateAdminLink() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (slug: string): Promise<AdminLink> =>
      unwrap(
        api.POST("/pages/{slug}/admin-link/rotate", {
          params: { path: { slug } },
        })
      ),
    onSuccess: (link, slug) => {
      queryClient.setQueryData(qk.adminLink.detail(slug), link)
    },
  })
}

/**
 * Hands the page to another admin. Owner or site admin only.
 *
 * The backend drops the new owner's admin row but does not re-add the old one,
 * so an owner who transfers away loses access to these settings entirely. The
 * caller has to navigate out — see `admins-table.tsx`.
 */
export function useTransferPageOwner() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ slug, ownerSub }: { slug: string; ownerSub: string }) =>
      unwrap(
        api.PATCH("/pages/{slug}/owner", {
          params: { path: { slug } },
          body: { owner_sub: ownerSub },
        })
      ),
    onSuccess: (page, { slug }) => {
      queryClient.setQueryData(qk.pages.detail(slug), page)
      void queryClient.invalidateQueries({ queryKey: qk.pages.all() })
    },
  })
}

/** Removes another admin. Owner or site admin only. */
export function useRemovePageAdmin() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ slug, userSub }: { slug: string; userSub: string }) =>
      unwrap(
        api.DELETE("/pages/{slug}/admins/{user_sub}", {
          params: { path: { slug, user_sub: userSub } },
        })
      ),
    onSuccess: (page, { slug }) => {
      queryClient.setQueryData(qk.pages.detail(slug), page)
      void queryClient.invalidateQueries({ queryKey: qk.pages.all() })
    },
  })
}

/** Leaves a page as an admin. Owners cannot leave this way. */
export function useLeavePage() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (slug: string) =>
      unwrap(
        api.DELETE("/pages/{slug}/admins/me", {
          params: { path: { slug } },
        })
      ),
    onSuccess: (page, slug) => {
      queryClient.setQueryData(qk.pages.detail(slug), page)
      void queryClient.invalidateQueries({ queryKey: qk.pages.all() })
    },
  })
}

/** Redeems a shareable admin-access link. Idempotent. */
export function acceptPageAdminLink(
  token: string
): Promise<AdminLinkAcceptResult> {
  return unwrap(
    api.POST("/pages/admin-links/accept", {
      body: { token },
    })
  )
}

export function useAcceptPageAdminLink() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: acceptPageAdminLink,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.pages.all() })
      await queryClient.invalidateQueries({ queryKey: qk.profiles.details() })
    },
  })
}

export interface PageEngagementFields {
  slug: string
  vote_score: number
  my_vote: PageVoteValue
  is_saved: boolean
}

function isPageEngagementItem(value: unknown): value is PageEngagementFields {
  if (typeof value !== "object" || value === null) return false
  return (
    "slug" in value &&
    typeof value.slug === "string" &&
    "vote_score" in value &&
    typeof value.vote_score === "number" &&
    "my_vote" in value &&
    (value.my_vote === -1 || value.my_vote === 0 || value.my_vote === 1) &&
    "is_saved" in value &&
    typeof value.is_saved === "boolean"
  )
}

function isInfinitePageChunk(value: unknown): value is Paginated<Page> {
  if (typeof value !== "object" || value === null) return false
  if ("items" in value && value.items !== undefined) {
    return Array.isArray(value.items) && value.items.every(isPageEngagementItem)
  }
  return "total" in value && "page" in value && "size" in value
}

function isInfinitePageList(
  value: unknown
): value is InfiniteData<Paginated<Page>> {
  if (typeof value !== "object" || value === null) return false
  return (
    "pages" in value &&
    Array.isArray(value.pages) &&
    value.pages.every(isInfinitePageChunk) &&
    "pageParams" in value &&
    Array.isArray(value.pageParams)
  )
}

function isProfileWithPages(value: unknown): value is Profile {
  if (typeof value !== "object" || value === null) return false
  return (
    "handle" in value &&
    typeof value.handle === "string" &&
    "pages" in value &&
    Array.isArray(value.pages) &&
    value.pages.every(isPageEngagementItem)
  )
}

export function applyOptimisticVote<T extends PageEngagementFields>(
  item: T,
  nextVote: PageVoteValue
): T {
  const currentVote = item.my_vote ?? 0
  if (currentVote === nextVote) return item
  return {
    ...item,
    my_vote: nextVote,
    vote_score: item.vote_score + (nextVote - currentVote),
  }
}

export function patchInfinitePageList(
  infinite: InfiniteData<Paginated<Page>>,
  slug: string,
  updater: <T extends PageEngagementFields>(item: T) => T
): InfiniteData<Paginated<Page>> {
  let changed = false
  const nextPages = infinite.pages.map((chunk) => {
    if (!chunk.items) return chunk
    let chunkChanged = false
    const nextItems = chunk.items.map((item) => {
      if (item.slug !== slug) return item
      const updated = updater(item)
      if (updated !== item) chunkChanged = true
      return updated
    })
    if (!chunkChanged) return chunk
    changed = true
    return { ...chunk, items: nextItems }
  })
  return changed ? { ...infinite, pages: nextPages } : infinite
}

export function patchProfilePageList(
  profile: Profile,
  slug: string,
  updater: <T extends PageEngagementFields>(item: T) => T
): Profile {
  const pages = profile.pages ?? []
  let changed = false
  const nextPages = pages.map((item) => {
    if (item.slug !== slug) return item
    const updated = updater(item)
    if (updated !== item) changed = true
    return updated
  })
  return changed ? { ...profile, pages: nextPages } : profile
}

export function patchPageEngagementInQueryData(
  data: unknown,
  slug: string,
  updater: <T extends PageEngagementFields>(item: T) => T
): unknown {
  if (isInfinitePageList(data)) {
    return patchInfinitePageList(data, slug, updater)
  }
  if (isProfileWithPages(data)) {
    return patchProfilePageList(data, slug, updater)
  }
  if (isPageEngagementItem(data) && data.slug === slug) {
    return updater(data)
  }
  return data
}

function patchCachedPageEngagement(
  queryClient: QueryClient,
  slug: string,
  updater: <T extends PageEngagementFields>(item: T) => T
): Array<[QueryKey, unknown]> {
  const snapshots: Array<[QueryKey, unknown]> = []
  for (const prefix of [qk.pages.all(), qk.profiles.details()]) {
    for (const [key, data] of queryClient.getQueriesData({
      queryKey: prefix,
    })) {
      const next = patchPageEngagementInQueryData(data, slug, updater)
      if (next !== data) {
        snapshots.push([key, data])
        queryClient.setQueryData(key, next)
      }
    }
  }
  return snapshots
}

/** Upvote, downvote, or clear the caller's vote on a Page with optimistic cache patching. */
export function useVotePage() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ slug, value }: { slug: string; value: PageVoteValue }) =>
      unwrap(
        api.PUT("/pages/{slug}/vote", {
          params: { path: { slug } },
          body: { value },
        })
      ),
    onMutate: async ({ slug, value }) => {
      await queryClient.cancelQueries({ queryKey: qk.pages.all() })
      await queryClient.cancelQueries({ queryKey: qk.profiles.details() })
      const snapshots = patchCachedPageEngagement(queryClient, slug, (item) =>
        applyOptimisticVote(item, value)
      )
      return { snapshots }
    },
    onSuccess: (result, { slug }) => {
      patchCachedPageEngagement(queryClient, slug, (item) => ({
        ...item,
        vote_score: result.vote_score,
        my_vote: result.my_vote,
      }))
    },
    onError: (error, _variables, context) => {
      for (const [key, previous] of context?.snapshots ?? []) {
        queryClient.setQueryData(key, previous)
      }
      toast.error(apiErrorMessage(error, "Couldn't update vote. Try again."))
    },
  })
}

/** Bookmark or unbookmark a Page with optimistic in-place cache patching. */
export function useToggleSavePage() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ slug, saved }: { slug: string; saved: boolean }) =>
      saved
        ? unwrap(
            api.PUT("/pages/{slug}/save", {
              params: { path: { slug } },
            })
          )
        : unwrap(
            api.DELETE("/pages/{slug}/save", {
              params: { path: { slug } },
            })
          ),
    onMutate: async ({ slug, saved }) => {
      await queryClient.cancelQueries({ queryKey: qk.pages.all() })
      await queryClient.cancelQueries({ queryKey: qk.profiles.details() })
      const snapshots = patchCachedPageEngagement(queryClient, slug, (item) =>
        item.is_saved === saved ? item : { ...item, is_saved: saved }
      )
      return { snapshots }
    },
    onSuccess: (result, { slug }) => {
      patchCachedPageEngagement(queryClient, slug, (item) => ({
        ...item,
        is_saved: result.is_saved,
      }))
      void queryClient.invalidateQueries({
        queryKey: qk.pages.savedAll(),
        refetchType: "inactive",
      })
    },
    onError: (error, _variables, context) => {
      for (const [key, previous] of context?.snapshots ?? []) {
        queryClient.setQueryData(key, previous)
      }
      toast.error(
        apiErrorMessage(error, "Couldn't update bookmark. Try again.")
      )
    },
  })
}

/**
 * True when a save was refused because the Page moved on since it was loaded:
 * the `409` whose `detail.code` is `page_revision_conflict`. The other `409` on
 * this route (a taken slug) carries a plain string and is not a conflict of
 * this kind.
 */
export function isPageRevisionConflict(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 409) return false
  const body = error.detail
  const detail =
    typeof body === "object" && body !== null && "detail" in body
      ? (body as { detail: unknown }).detail
      : body
  return (
    typeof detail === "object" &&
    detail !== null &&
    (detail as { code?: unknown }).code === "page_revision_conflict"
  )
}

/**
 * Publishes Puck editor design changes (`page_content` + `content_text`).
 *
 * `baseRevision` is the revision the editor loaded; the server refuses the
 * write with a 409 (see `isPageRevisionConflict`) if the Page has changed since.
 */
export function usePublishPage() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      slug,
      pageContent,
      contentText,
      baseRevision,
    }: {
      slug: string
      pageContent: Record<string, unknown>
      contentText: string
      baseRevision?: number
    }) =>
      unwrap(
        api.PATCH("/pages/{slug}", {
          params: { path: { slug } },
          body: {
            page_content: pageContent,
            content_text: contentText,
            base_revision: baseRevision,
          },
        })
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.pages.all() })
      await queryClient.invalidateQueries({ queryKey: qk.profiles.details() })
    },
  })
}

/**
 * Which controls a single admin row may show.
 *
 * The rules are not derivable from role alone, and the server enforces each of
 * them separately:
 *  - the owner row is inert — the backend refuses a self-remove (`remove_admin`)
 *    and a self-transfer would be a no-op, so neither button is offered;
 *  - you cannot remove or demote yourself, only leave;
 *  - `can_manage_admins` is the gate, NOT `can_change_owner` — the latter is
 *    site-admin-only (`get_page_permissions`), which would hide transfer
 *    from the owner, who is the person who most needs it.
 */
export function adminPageActions(
  row: { isSelf: boolean; isOwner: boolean },
  canManageAdmins: boolean
): { canManage: boolean; canLeave: boolean } {
  return {
    canManage: canManageAdmins && !row.isOwner && !row.isSelf,
    canLeave: row.isSelf && !row.isOwner,
  }
}

export function pageOwnership(page: Page, meSub: string): PageOwnership {
  return page.owner === meSub ? "owner" : "admin"
}

/** The relationship in words, for a badge or a cell. */
export function ownershipLabel(ownership: PageOwnership) {
  return PAGE_OWNERSHIP[ownership]
}

/**
 * Turns a react-table sort event into the route's `sort` / `order` pair.
 *
 * One column, one direction, because the backend has one sort key. react-table
 * would happily stack a second sort on shift-click, and this deliberately does
 * not: the empty case *clears* the sort rather than starting a compound one,
 * because nothing in either table lets a user remove the first entry, and a
 * table stuck on an invisible compound sort is a support question.
 *
 * `isSortable` is passed in rather than imported because the two tables sort by
 * different whitelists — pages by name / visibility / created_at, admins by
 * name / created_at — and an id neither accepts is treated as no sort at all
 * rather than written to the URL. A renamed column, or a link someone edited,
 * would otherwise flash a row before `validateSearch` rejected it.
 */
export function sortingToSearch<T extends PageSort | PageAdminSort>(
  sorting: { id: string; desc: boolean }[],
  isSortable: (id: string) => id is T
): { sort?: T; order?: PageOrder } {
  const first = sorting[0]
  if (!first || !isSortable(first.id)) {
    return { sort: undefined, order: undefined }
  }
  return {
    sort: first.id,
    order: first.desc ? "desc" : "asc",
  }
}

/**
 * Whether the server will accept an edit to this field, for this user.
 *
 * Read `editable_fields` and not a role check — see the equivalent on events.
 */
export function canEditField(page: Page, field: string): boolean {
  return page.permissions.editable_fields.includes(field)
}

/**
 * The account page's Page stats, from two totals the API already returns: how
 * many Pages the viewer owns, and how many they own or administer. An owned
 * Page is also administered by its owner, and the API counts it once, so the
 * administered figure is what is left over.
 */
export function pageStats({ owned, total }: { owned: number; total: number }) {
  return {
    owned,
    administered: Math.max(total - owned, 0),
    remaining: Math.max(MAX_PAGES_PER_OWNER - owned, 0),
  }
}
