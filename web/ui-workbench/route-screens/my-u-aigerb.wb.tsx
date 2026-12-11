// Stands in for /my/u/$handle (my.nuspace.kz/u/$handle), with $handle
// substituted as "aigerb". Also the landing destination when visiting
// my.nuspace.kz/ signed in, with Profile selected in the sidebar.

import { useMemo, useState } from "react"

import {
  CameraIcon,
  CheckIcon,
  ExternalLinkIcon,
  GlobeIcon,
  PaletteIcon,
  PencilIcon,
  PlusIcon,
  SettingsIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"

import {
  PAGE_VISIBILITY_FILTERS,
} from "@/lib/pages/constants"
import type { PageOwnership, PageVisibilityValue } from "@/lib/pages/types"
import { MultiFilter, SearchFilter } from "@/components/shared/list-filters"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { CardGrid } from "@/components/shared/page/card-grid"
import { visibilityLabel } from "@/components/shared/pages/visibilities"
import { SettingsSection } from "@/components/shared/settings/settings-section"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"

import {
  EditAvatarDialog,
  EditBannerDialog,
  ExternalPageCard,
  ME_PROFILE,
  MY_OWNED_PAGES,
  MyHostShell,
  SHARED_WITH_ME_PAGES,
  type ProfileLinkItem,
} from "./my-host.wb.demo"

type ViewerRole = "owner" | "member" | "guest"

const MAX_BIO = 500
const MAX_LINKS = 10

function isHttpUrl(raw: string) {
  const trimmed = raw.trim()
  return trimmed.startsWith("https://") || trimmed.startsWith("http://")
}

function ViewerSwitcher({
  viewer,
  onChange,
}: {
  viewer: ViewerRole
  onChange: (next: ViewerRole) => void
}) {
  const options: { value: ViewerRole; label: string }[] = [
    { value: "owner", label: "Owner (can_edit)" },
    { value: "member", label: "Member" },
    { value: "guest", label: "Guest" },
  ]

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-wrap items-center gap-1 rounded-full border bg-background/95 p-1 shadow-lg backdrop-blur">
      {options.map((option) => (
        <Button
          key={option.value}
          size="xs"
          variant={viewer === option.value ? "default" : "ghost"}
          className="rounded-full"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  )
}

export default function MyStructuredProfileScreen() {
  const [viewer, setViewer] = useState<ViewerRole>("owner")
  const canEdit = viewer === "owner"
  const signedIn = viewer !== "guest"

  const [banner, setBanner] = useState<string | null>(ME_PROFILE.banner)
  const [bannerDialogOpen, setBannerDialogOpen] = useState(false)
  const [bannerDialogKey, setBannerDialogKey] = useState(0)

  const [picture, setPicture] = useState<string | null>(ME_PROFILE.picture)
  const [avatarDialogOpen, setAvatarDialogOpen] = useState(false)
  const [avatarDialogKey, setAvatarDialogKey] = useState(0)

  const [bio, setBio] = useState(ME_PROFILE.bio)
  const [editingBio, setEditingBio] = useState(false)
  const [bioDraft, setBioDraft] = useState(bio)

  const [links, setLinks] = useState<ProfileLinkItem[]>(ME_PROFILE.links)
  const [editingLinks, setEditingLinks] = useState(false)
  const [linksDraft, setLinksDraft] = useState<ProfileLinkItem[]>(links)
  const [linkError, setLinkError] = useState<string | null>(null)

  const [roleTab, setRoleTab] = useState<PageOwnership>("owner")
  const [visibilities, setVisibilities] = useState<PageVisibilityValue[]>([])
  const [pageQuery, setPageQuery] = useState("")

  const displayedPages = useMemo(() => {
    if (!canEdit) {
      return MY_OWNED_PAGES.filter((page) => {
        if (viewer === "member") return page.visibility !== "private"
        return page.visibility === "public"
      })
    }

    const pool = roleTab === "owner" ? MY_OWNED_PAGES : SHARED_WITH_ME_PAGES
    const needle = pageQuery.trim().toLowerCase()
    return pool.filter((page) => {
      if (visibilities.length > 0 && !visibilities.includes(page.visibility)) {
        return false
      }
      if (!needle) return true
      return `${page.name} ${page.slug} ${page.description ?? ""}`
        .toLowerCase()
        .includes(needle)
    })
  }, [canEdit, pageQuery, roleTab, viewer, visibilities])

  const hasActiveFilters =
    visibilities.length > 0 || pageQuery.trim().length > 0

  const saveBio = () => {
    setBio(bioDraft.trim().slice(0, MAX_BIO))
    setEditingBio(false)
  }

  const saveLinks = () => {
    const cleaned = linksDraft
      .map((item) => ({ label: item.label.trim(), url: item.url.trim() }))
      .filter((item) => item.label.length > 0 || item.url.length > 0)

    if (cleaned.length > MAX_LINKS) {
      setLinkError(`Up to ${MAX_LINKS} links allowed.`)
      return
    }
    const invalid = cleaned.find((item) => !item.label || !isHttpUrl(item.url))
    if (invalid) {
      setLinkError("Each link needs a label and http:// or https:// URL.")
      return
    }

    setLinks(cleaned)
    setLinksDraft(cleaned)
    setLinkError(null)
    setEditingLinks(false)
  }

  const initials = ME_PROFILE.name
    .split(" ")
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("")

  return (
    <>
      <MyHostShell
        activeSection={canEdit ? "profile" : null}
        signedIn={signedIn}
        onSignOut={() => setViewer("guest")}
        onSignIn={() => setViewer("owner")}
      >
        <Page>
          {/* Profile header */}
          <section className="space-y-4 border-b border-border/60 pb-6">
            <div className="relative aspect-3/1 overflow-hidden rounded-xl border border-border/60 bg-page/10">
              <ResilientImage
                src={banner}
                alt={`${ME_PROFILE.name} banner`}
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
                  onClick={() => {
                    setBannerDialogKey((k) => k + 1)
                    setBannerDialogOpen(true)
                  }}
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
                    src={picture}
                    alt={ME_PROFILE.name}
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
                      onClick={() => {
                        setAvatarDialogKey((k) => k + 1)
                        setAvatarDialogOpen(true)
                      }}
                    >
                      <CameraIcon aria-hidden />
                    </Button>
                  ) : null}
                </div>

                <div className="min-w-0 pb-0.5">
                  <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                    {ME_PROFILE.name}
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    @{ME_PROFILE.handle}
                  </p>
                </div>
              </div>

              {canEdit ? (
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="outline"
                    nativeButton={false}
                    render={<a href="?c=my-settings" />}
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
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingBio(false)}
                      >
                        <XIcon aria-hidden />
                        Cancel
                      </Button>
                      <Button size="sm" onClick={saveBio}>
                        <CheckIcon aria-hidden />
                        Save
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  {bio ? (
                    <p className="text-sm leading-relaxed text-foreground/90">
                      {bio}
                    </p>
                  ) : canEdit ? (
                    <p className="text-sm text-muted-foreground">No bio yet.</p>
                  ) : null}
                  {canEdit ? (
                    <Button
                      size="xs"
                      variant="ghost"
                      className="-ml-2 text-muted-foreground"
                      onClick={() => {
                        setBioDraft(bio)
                        setEditingBio(true)
                      }}
                    >
                      <PencilIcon aria-hidden />
                      {bio ? "Edit bio" : "Add bio"}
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
                          setLinksDraft(
                            linksDraft.filter((_, i) => i !== index)
                          )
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
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditingLinks(false)}
                    >
                      Cancel
                    </Button>
                    <Button size="sm" onClick={saveLinks}>
                      Save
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
            title="Pages"
            actions={
              canEdit ? (
                <PageAction icon={PlusIcon} href="?c=my-create">
                  Create Page
                </PageAction>
              ) : undefined
            }
          >
            {canEdit ? (
              <div className="space-y-3">
                <Tabs
                  value={roleTab}
                  onValueChange={(next) => {
                    if (next === "owner" || next === "admin") {
                      setRoleTab(next)
                    }
                  }}
                >
                  <TabsList variant="line">
                    <TabsTrigger value="owner">My</TabsTrigger>
                    <TabsTrigger value="admin">Shared with me</TabsTrigger>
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
                    onChange={setVisibilities}
                  />
                </div>
              </div>
            ) : null}

            {displayedPages.length === 0 ? (
              <Empty className="border border-dashed">
                <EmptyHeader>
                  <EmptyTitle>
                    {hasActiveFilters && canEdit
                      ? "No pages match your filters"
                      : "No visible Pages"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {hasActiveFilters && canEdit
                      ? "Try a different tab, visibility filter, or search."
                      : "No Pages published here yet."}
                  </EmptyDescription>
                </EmptyHeader>
                {hasActiveFilters && canEdit ? (
                  <EmptyContent>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setVisibilities([])
                        setPageQuery("")
                      }}
                    >
                      Clear filters
                    </Button>
                  </EmptyContent>
                ) : null}
              </Empty>
            ) : (
              <CardGrid columns={2}>
                {displayedPages.map((page) => (
                  <ExternalPageCard
                    key={page.id}
                    page={page}
                    actions={
                      canEdit ? (
                        <>
                          <Badge variant="outline">
                            {visibilityLabel(page.visibility)}
                          </Badge>
                          <span className="ml-auto flex gap-2">
                            <Button
                              size="icon-sm"
                              variant="outline"
                              aria-label={`Design ${page.name}`}
                              nativeButton={false}
                              render={<a href="?c=p-icpc-2026-editor" />}
                            >
                              <PaletteIcon aria-hidden />
                            </Button>
                            {page.role === "owner" ? (
                              <Button
                                size="icon-sm"
                                variant="outline"
                                aria-label={`Settings for ${page.name}`}
                                nativeButton={false}
                                render={<a href="?c=p-icpc-2026-settings" />}
                              >
                                <SettingsIcon aria-hidden />
                              </Button>
                            ) : null}
                          </span>
                        </>
                      ) : undefined
                    }
                  />
                ))}
              </CardGrid>
            )}
          </SettingsSection>
        </Page>

        <EditAvatarDialog
          key={`avatar-${avatarDialogKey}`}
          open={avatarDialogOpen}
          onOpenChange={setAvatarDialogOpen}
          current={picture}
          initials={initials}
          onSave={setPicture}
        />

        <EditBannerDialog
          key={`banner-${bannerDialogKey}`}
          open={bannerDialogOpen}
          onOpenChange={setBannerDialogOpen}
          current={banner}
          onSave={setBanner}
        />
      </MyHostShell>

      <ViewerSwitcher viewer={viewer} onChange={setViewer} />
    </>
  )
}
