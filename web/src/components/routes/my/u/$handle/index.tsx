import { useEffect, useMemo, useState } from "react"
import { Link } from "@tanstack/react-router"
import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import {
  CameraIcon,
  CheckIcon,
  ExternalLinkIcon,
  GlobeIcon,
  LockIcon,
  PaletteIcon,
  PencilIcon,
  PlusIcon,
  SettingsIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import type { ProfileSearch } from "@/routes/_app/_account/my/u/$handle"
import { qk } from "@/api/query-keys"
import { EditAvatarDialog } from "@/components/shared/media/edit-avatar-dialog"
import { EditBannerDialog } from "@/components/shared/media/edit-banner-dialog"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import type { ImageDraftChoice } from "@/components/shared/media/use-cropped-image-draft"
import {
  MultiFilter,
  SearchFilter,
  SortSelect,
} from "@/components/shared/list-filters"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { CardGrid, CardGridSkeleton } from "@/components/shared/page/card-grid"
import { ExternalPageCard } from "@/components/shared/pages/external-page-card"
import { EmptyState } from "@/components/shared/query/boundary"
import { InfiniteList } from "@/components/shared/query/infinite-list"
import { SettingsSection } from "@/components/shared/settings/settings-section"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useDebounced } from "@/hooks/use-debounced"
import { useInfiniteList } from "@/hooks/use-infinite-list"
import { useSession } from "@/hooks/use-session"
import {
  fetchMyPages,
  fetchSavedPages,
  pageListSortParams,
  pageOwnership,
  savedPageSortParam,
} from "@/lib/pages"
import {
  DEFAULT_MY_PAGES_SORT,
  DEFAULT_SAVED_PAGES_SORT,
  MY_PAGES_SORT_OPTIONS,
  PAGE_VISIBILITY_FILTERS,
  SAVED_PAGES_SORT_OPTIONS,
} from "@/lib/pages/constants"
import type {
  PageListSort,
  PageOwnership,
  PageVisibilityValue,
} from "@/lib/pages/types"
import { beginLogin } from "@/lib/user"
import {
  MAX_BIO,
  MAX_LINKS,
  myProfileQueryOptions,
  profileLinkSchema,
  profileLinksSchema,
  profileQueryOptions,
  useDeleteProfileMedia,
  useUploadProfileMedia,
  useUpdateProfileSettings,
  type ProfileLinkItem,
  type ProfileMediaSlot,
} from "@/lib/profiles"

function useMediaSlotActions(slot: ProfileMediaSlot) {
  const upload = useUploadProfileMedia(slot)
  const remove = useDeleteProfileMedia(slot)

  return {
    isPending: upload.isPending || remove.isPending,
    save: async (choice: ImageDraftChoice, close: () => void) => {
      try {
        if (choice.kind === "upload") {
          await upload.mutateAsync(choice.file)
          toast.success(slot === "picture" ? "Photo updated." : "Banner updated.")
        } else if (choice.kind === "remove") {
          await remove.mutateAsync()
          toast.success(slot === "picture" ? "Photo removed." : "Banner removed.")
        }
        close()
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not update image. Try again."))
      }
    },
  }
}

interface ProfileScreenProps {
  handle: string
  search: ProfileSearch
  onSearchChange: (
    updater: (previous: ProfileSearch) => ProfileSearch,
    replace?: boolean
  ) => void
}

export function ProfileScreen({
  handle,
  search,
  onSearchChange,
}: ProfileScreenProps) {
  const { data: profile } = useSuspenseQuery(profileQueryOptions(handle))
  const session = useSession()
  const isPrivate = profile.is_private
  const isOwner = Boolean(
    !isPrivate && session && session.user.handle === profile.handle
  )
  const canEdit = !isPrivate && profile.can_edit

  const mySettings = useQuery({
    ...myProfileQueryOptions(),
    enabled: isOwner,
  })
  const updateProfile = useUpdateProfileSettings()
  const avatarActions = useMediaSlotActions("picture")
  const bannerActions = useMediaSlotActions("banner")

  const [avatarDialogOpen, setAvatarDialogOpen] = useState(false)
  const [bannerDialogOpen, setBannerDialogOpen] = useState(false)

  const [editingBio, setEditingBio] = useState(false)
  const [bioDraft, setBioDraft] = useState(profile.bio ?? "")

  const [editingLinks, setEditingLinks] = useState(false)
  const [linksDraft, setLinksDraft] = useState<ProfileLinkItem[]>(
    profile.links ?? []
  )
  const [linkError, setLinkError] = useState<string | null>(null)

  // Tab, search, visibility and sort live in the URL (see the route's search
  // schema). Only the text box keeps local state, debounced into `q`.
  const roleTab: PageOwnership | "saved" = search.tab ?? "owner"
  const q = search.q
  const visibilities = useMemo<PageVisibilityValue[]>(
    () => search.visibility ?? [],
    [search.visibility]
  )
  const [pageQuery, setPageQuery] = useState(q ?? "")
  const debouncedPageQuery = useDebounced(pageQuery)

  const [previousQuery, setPreviousQuery] = useState(q)
  if (previousQuery !== q) {
    setPreviousQuery(q)
    setPageQuery(q ?? "")
  }

  useEffect(() => {
    onSearchChange(
      (previous) => ({ ...previous, q: debouncedPageQuery || undefined }),
      true
    )
  }, [debouncedPageQuery, onSearchChange])

  const isSavedTab = roleTab === "saved"
  const defaultSort: PageListSort = isSavedTab
    ? DEFAULT_SAVED_PAGES_SORT
    : DEFAULT_MY_PAGES_SORT
  const sortOptions = isSavedTab
    ? SAVED_PAGES_SORT_OPTIONS
    : MY_PAGES_SORT_OPTIONS
  // A URL carrying the other tab's sort (e.g. "saved" on Owned) falls back.
  const sort: PageListSort = sortOptions.some(
    (option) => option.value === search.sort
  )
    ? (search.sort ?? defaultSort)
    : defaultSort

  const ownerFilters = useMemo(
    () => ({
      role: roleTab === "saved" ? undefined : roleTab,
      visibility: visibilities.length > 0 ? visibilities : undefined,
      keyword: q || undefined,
      ...pageListSortParams(sort),
    }),
    [roleTab, visibilities, q, sort]
  )

  const savedFilters = useMemo(
    () => ({
      visibility: visibilities.length > 0 ? visibilities : undefined,
      keyword: q || undefined,
      sort: savedPageSortParam(sort),
    }),
    [visibilities, q, sort]
  )

  const myPagesList = useInfiniteList({
    enabled: isOwner,
    queryKey: isSavedTab
      ? qk.pages.saved(savedFilters)
      : qk.pages.mine(ownerFilters),
    fetchPage: (page) =>
      isSavedTab
        ? fetchSavedPages(savedFilters, page)
        : fetchMyPages(ownerFilters, page),
  })

  const hasActiveFilters =
    visibilities.length > 0 || pageQuery.trim().length > 0

  const fullName = `${profile.name} ${profile.surname}`.trim()

  if (isPrivate) {
    return (
      <Page title={fullName}>
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LockIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>This profile is private</EmptyTitle>
            <EmptyDescription>
              {session
                ? "This person keeps their profile private."
                : "This profile is private or restricted to signed-in members."}
            </EmptyDescription>
          </EmptyHeader>
          {!session ? (
            <EmptyContent>
              <Button variant="outline" onClick={() => beginLogin()}>
                Sign in
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      </Page>
    )
  }

  const initials =
    `${profile.name.charAt(0)}${profile.surname.charAt(0)}`.toUpperCase() ||
    profile.handle.charAt(0).toUpperCase()

  const links = profile.links ?? []
  const visitorPages = profile.pages ?? []

  const saveBio = async () => {
    const trimmed = bioDraft.trim().slice(0, MAX_BIO)
    try {
      await updateProfile.mutateAsync({ bio: trimmed })
      toast.success("Bio saved.")
      setEditingBio(false)
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not save bio. Try again."))
    }
  }

  const saveLinks = async () => {
    const nonEmpty = linksDraft
      .map((item) => ({ label: item.label.trim(), url: item.url.trim() }))
      .filter((item) => item.label.length > 0 || item.url.length > 0)

    const schema = profileLinksSchema()
    const batchResult = schema.safeParse(nonEmpty)
    if (!batchResult.success) {
      const itemSchema = profileLinkSchema()
      const firstInvalid = nonEmpty.find(
        (item) => !itemSchema.safeParse(item).success
      )
      setLinkError(
        firstInvalid
          ? "Each link needs a label and http:// or https:// URL."
          : (batchResult.error.issues[0]?.message ?? "Check your links.")
      )
      return
    }

    try {
      await updateProfile.mutateAsync({ links: batchResult.data })
      setLinkError(null)
      setEditingLinks(false)
      toast.success("Links saved.")
    } catch (error) {
      setLinkError(apiErrorMessage(error, "Could not save links. Try again."))
    }
  }

  return (
    <Page>
      {/* Profile header */}
      <section className="space-y-4 border-b border-border/60 pb-6">
        <div className="relative aspect-3/1 overflow-hidden rounded-xl border border-border/60 bg-page/10">
          <ResilientImage
            src={profile.banner}
            alt={`${fullName} banner`}
            containerClassName="size-full"
            eager
            fallback={
              <span className="block size-full bg-page/10" aria-hidden />
            }
          />

          {canEdit ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="absolute right-3 bottom-3 shadow-sm"
              onClick={() => setBannerDialogOpen(true)}
            >
              <CameraIcon aria-hidden />
              Edit banner
            </Button>
          ) : null}
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <div className="relative -mt-12 shrink-0 rounded-full bg-background p-1 ring-1 ring-border sm:-mt-14">
              <ResilientImage
                src={profile.picture}
                alt={fullName}
                containerClassName="size-20 rounded-full sm:size-24"
                eager
                fallback={
                  <span
                    aria-hidden
                    className="grid size-full place-items-center bg-page/15 text-2xl font-semibold text-page"
                  >
                    {initials}
                  </span>
                }
              />
              {canEdit ? (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="secondary"
                  aria-label="Edit profile photo"
                  className="absolute right-0 bottom-0 rounded-full border shadow-sm"
                  onClick={() => setAvatarDialogOpen(true)}
                >
                  <CameraIcon aria-hidden />
                </Button>
              ) : null}
            </div>

            <div className="min-w-0 pb-0.5">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {fullName}
              </h1>
              <p className="text-sm text-muted-foreground">
                @{profile.handle}
              </p>
            </div>
          </div>

          {canEdit ? (
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link to="/my/settings" />}
              >
                <SettingsIcon aria-hidden />
                Settings
              </Button>
            </div>
          ) : null}
        </div>

        {/* Bio */}
        <div className="max-w-2xl space-y-2 pt-1">
          {editingBio && canEdit ? (
            <div className="space-y-2">
              <Textarea
                value={bioDraft}
                maxLength={MAX_BIO}
                rows={3}
                aria-label="Profile bio"
                placeholder="Write a short bio..."
                onChange={(event) => setBioDraft(event.target.value)}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {bioDraft.length} / {MAX_BIO}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={updateProfile.isPending}
                    onClick={() => setEditingBio(false)}
                  >
                    <XIcon aria-hidden />
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={updateProfile.isPending}
                    onClick={() => {
                      void saveBio()
                    }}
                  >
                    <CheckIcon aria-hidden />
                    {updateProfile.isPending ? "Saving…" : "Save"}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {profile.bio ? (
                <p className="text-sm/relaxed text-foreground/90">
                  {profile.bio}
                </p>
              ) : canEdit ? (
                <p className="text-sm text-muted-foreground">No bio yet.</p>
              ) : null}
              {canEdit ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="-ml-2 text-muted-foreground"
                  onClick={() => {
                    setBioDraft(profile.bio ?? "")
                    setEditingBio(true)
                  }}
                >
                  <PencilIcon aria-hidden />
                  {profile.bio ? "Edit bio" : "Add bio"}
                </Button>
              ) : null}
            </div>
          )}
        </div>

        {/* Structured Links */}
        {editingLinks && canEdit ? (
          <div className="max-w-2xl space-y-2.5 pt-1">
            <div className="space-y-2">
              {linksDraft.map((item, index) => (
                <div
                  key={index}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] items-center gap-2"
                >
                  <Input
                    value={item.label}
                    placeholder="Label"
                    aria-label={`Link ${index + 1} label`}
                    onChange={(event) => {
                      const next = [...linksDraft]
                      next[index] = { ...item, label: event.target.value }
                      setLinksDraft(next)
                    }}
                  />
                  <Input
                    value={item.url}
                    placeholder="https://..."
                    aria-label={`Link ${index + 1} URL`}
                    onChange={(event) => {
                      const next = [...linksDraft]
                      next[index] = { ...item, url: event.target.value }
                      setLinksDraft(next)
                    }}
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove link ${index + 1}`}
                    onClick={() =>
                      setLinksDraft(linksDraft.filter((_, i) => i !== index))
                    }
                  >
                    <Trash2Icon aria-hidden />
                  </Button>
                </div>
              ))}
            </div>

            {linkError ? (
              <p className="text-xs text-destructive">{linkError}</p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={linksDraft.length >= MAX_LINKS}
                onClick={() =>
                  setLinksDraft([
                    ...linksDraft,
                    { label: "", url: "https://" },
                  ])
                }
              >
                <PlusIcon aria-hidden />
                Add link ({linksDraft.length}/{MAX_LINKS})
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={updateProfile.isPending}
                  onClick={() => setEditingLinks(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={updateProfile.isPending}
                  onClick={() => {
                    void saveLinks()
                  }}
                >
                  {updateProfile.isPending ? "Saving…" : "Save"}
                </Button>
              </div>
            </div>
          </div>
        ) : links.length > 0 || canEdit ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {links.map((item) => (
              <a
                key={`${item.label}-${item.url}`}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <GlobeIcon
                  className="size-3.5 text-muted-foreground"
                  aria-hidden
                />
                <span>{item.label}</span>
                <ExternalLinkIcon
                  className="size-3 text-muted-foreground"
                  aria-hidden
                />
              </a>
            ))}

            {canEdit ? (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                className="text-muted-foreground"
                onClick={() => {
                  setLinksDraft(links)
                  setLinkError(null)
                  setEditingLinks(true)
                }}
              >
                <PencilIcon aria-hidden />
                {links.length > 0 ? "Edit links" : "Add links"}
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Pages */}
      <SettingsSection
        title={isOwner ? "My Pages" : "Pages"}
        actions={
          isOwner ? (
            <PageAction icon={PlusIcon} to="/my/create">
              Create Page
            </PageAction>
          ) : undefined
        }
      >
        {isOwner ? (
          <>
            <div className="space-y-3">
              <Tabs
                value={roleTab}
                onValueChange={(next) => {
                  if (
                    next === "owner" ||
                    next === "admin" ||
                    next === "saved"
                  ) {
                    // Each tab has its own sort options, so the sort resets.
                    onSearchChange((previous) => ({
                      ...previous,
                      tab: next === "owner" ? undefined : next,
                      sort: undefined,
                    }))
                  }
                }}
              >
                <TabsList variant="line">
                  <TabsTrigger value="owner">Owned by me</TabsTrigger>
                  <TabsTrigger value="admin">Shared with me</TabsTrigger>
                  <TabsTrigger value="saved">Saved</TabsTrigger>
                </TabsList>
              </Tabs>

              <div className="flex flex-wrap items-center gap-2">
                <SearchFilter
                  className="w-full max-w-xs sm:w-64 sm:flex-none"
                  value={pageQuery}
                  onChange={setPageQuery}
                  placeholder="Search pages..."
                  label="Search your pages"
                />
                <MultiFilter
                  label="Visibility"
                  selected={visibilities}
                  options={PAGE_VISIBILITY_FILTERS}
                  onChange={(next) => {
                    onSearchChange((previous) => ({
                      ...previous,
                      visibility: next.length > 0 ? next : undefined,
                    }))
                  }}
                />
                <SortSelect
                  value={sort}
                  options={sortOptions}
                  onChange={(next) => {
                    onSearchChange((previous) => ({
                      ...previous,
                      sort: next === defaultSort ? undefined : next,
                    }))
                  }}
                />
              </div>
            </div>

            <InfiniteList
              items={myPagesList.items}
              getKey={(page) => page.id}
              renderItem={(page) => {
                const canEditPage = page.permissions.can_edit
                const isPageOwner = Boolean(
                  session && pageOwnership(page, session.user.sub) === "owner"
                )
                return (
                  <ExternalPageCard
                    page={page}
                    showVisibility
                    showOwner={roleTab !== "owner"}
                    actions={
                      canEditPage || isPageOwner ? (
                        <>
                          {canEditPage ? (
                            <Button
                              size="icon-sm"
                              variant="outline"
                              aria-label={`Design ${page.name}`}
                              nativeButton={false}
                              render={
                                <Link
                                  to="/my/p/$slug/edit"
                                  params={{ slug: page.slug }}
                                />
                              }
                            >
                              <PaletteIcon aria-hidden />
                            </Button>
                          ) : null}
                          {isPageOwner ? (
                            <Button
                              size="icon-sm"
                              variant="outline"
                              aria-label={`Settings for ${page.name}`}
                              nativeButton={false}
                              render={
                                <Link
                                  to="/my/p/$slug/settings"
                                  params={{ slug: page.slug }}
                                />
                              }
                            >
                              <SettingsIcon aria-hidden />
                            </Button>
                          ) : null}
                        </>
                      ) : undefined
                    }
                  />
                )
              }}
              isPending={myPagesList.isPending}
              pending={<CardGridSkeleton columns={1} variant="compact" />}
              isError={myPagesList.isError}
              error={myPagesList.error}
              refetch={() => {
                void myPagesList.refetch()
              }}
              hasNextPage={myPagesList.hasNextPage}
              isFetchingNextPage={myPagesList.isFetchingNextPage}
              fetchNextPage={() => {
                void myPagesList.fetchNextPage()
              }}
              empty={
                <Empty className="border border-dashed">
                  <EmptyHeader>
                    <EmptyTitle>
                      {hasActiveFilters
                        ? "No pages match your filters"
                        : roleTab === "saved"
                          ? "No saved Pages"
                          : roleTab === "admin"
                            ? "No shared Pages"
                            : "No visible Pages"}
                    </EmptyTitle>
                    <EmptyDescription>
                      {hasActiveFilters
                        ? "Try a different tab, visibility filter, or search."
                        : roleTab === "saved"
                          ? "Bookmark Pages to find them quickly here."
                          : roleTab === "admin"
                            ? "Pages you administer appear here."
                            : "Create your first Page to publish on my.nuspace.kz."}
                    </EmptyDescription>
                  </EmptyHeader>
                  {hasActiveFilters ? (
                    <EmptyContent>
                      <Button
                        variant="outline"
                        onClick={() => {
                          onSearchChange((previous) => ({
                            ...previous,
                            visibility: undefined,
                            q: undefined,
                          }))
                          setPageQuery("")
                        }}
                      >
                        Clear filters
                      </Button>
                    </EmptyContent>
                  ) : null}
                </Empty>
              }
            >
              {(rendered) => <CardGrid columns={1}>{rendered}</CardGrid>}
            </InfiniteList>
          </>
        ) : visitorPages.length === 0 ? (
          <EmptyState
            title="No visible Pages"
            description="No Pages published here yet."
          />
        ) : (
          <CardGrid columns={1}>
            {visitorPages.map((page) => (
              <ExternalPageCard key={page.id} page={page} />
            ))}
          </CardGrid>
        )}
      </SettingsSection>

      <EditAvatarDialog
        open={avatarDialogOpen}
        onOpenChange={setAvatarDialogOpen}
        current={mySettings.data?.picture ?? null}
        initials={initials}
        isPending={avatarActions.isPending}
        onSave={(choice) =>
          avatarActions.save(choice, () => setAvatarDialogOpen(false))
        }
      />

      <EditBannerDialog
        open={bannerDialogOpen}
        onOpenChange={setBannerDialogOpen}
        current={profile.banner}
        isPending={bannerActions.isPending}
        onSave={(choice) =>
          bannerActions.save(choice, () => setBannerDialogOpen(false))
        }
      />
    </Page>
  )
}
