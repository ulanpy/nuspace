// Shared fixtures, unified `my` host shell, CreatePageDialog, and media edit
// dialogs for #454.

import { useEffect, useRef, useState, type ReactNode } from "react"

import {
  CheckCircle2Icon,
  FileTextIcon,
  LogInIcon,
  MenuIcon,
  Trash2Icon,
  UploadIcon,
  UserIcon,
  UsersIcon,
} from "lucide-react"

import { ACCEPTED_IMAGE_TYPES, validateImage } from "@/lib/media"
import { RESERVED_SLUGS, SLUG_PATTERN } from "@/lib/slug"
import { visibilityLabel } from "@/components/shared/pages/visibilities"
import { VisibilityPicker } from "@/components/shared/pages/visibility-picker"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import type { PageVisibilityValue } from "@/lib/pages/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

import {
  SidebarRail,
  SidebarSheet,
  type RailItem,
} from "../components/app-sidebar.wb"
import { FOOTER_LINKS } from "../components/service-hosts"
import { SiteHeader } from "../components/site-header.wb"

export type MySection = "profile" | "people" | "pages" | null

export const MY_RESERVED_WORDS = [
  ...RESERVED_SLUGS,
  "discover",
  "p",
  "t",
  "u",
] as const

const svgBanner = (a: string, b: string, label?: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400" viewBox="0 0 1200 400">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${a}"/>
          <stop offset="1" stop-color="${b}"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="400" fill="url(#g)"/>
      ${
        label
          ? `<text x="600" y="216" font-family="system-ui,sans-serif" font-size="52" font-weight="600" fill="#ffffff" opacity="0.88" text-anchor="middle">${label}</text>`
          : ""
      }
    </svg>`
  )}`

const svgAvatar = (fill: string, initials: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
      <rect width="200" height="200" fill="${fill}"/>
      <text x="100" y="124" font-family="system-ui,sans-serif" font-size="72" font-weight="600" fill="#ffffff" fill-opacity="0.94" text-anchor="middle">${initials}</text>
    </svg>`
  )}`

export const DEFAULT_TEMPLATE_BANNER = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400" viewBox="0 0 1200 400">
    <rect width="1200" height="400" fill="#f1f5f9"/>
    <rect x="280" y="56" width="640" height="96" rx="14" fill="#ffffff" stroke="#dce3ee" stroke-width="2"/>
    <rect x="316" y="88" width="220" height="16" rx="6" fill="#94a3b8"/>
    <rect x="316" y="116" width="320" height="10" rx="5" fill="#cbd5e1"/>
    <rect x="280" y="176" width="308" height="168" rx="14" fill="#ffffff" stroke="#dce3ee" stroke-width="2"/>
    <rect x="612" y="176" width="308" height="168" rx="14" fill="#ffffff" stroke="#dce3ee" stroke-width="2"/>
    <rect x="316" y="210" width="144" height="14" rx="5" fill="#94a3b8"/>
    <rect x="316" y="240" width="228" height="10" rx="5" fill="#cbd5e1"/>
    <rect x="316" y="264" width="192" height="10" rx="5" fill="#cbd5e1"/>
    <rect x="648" y="210" width="144" height="14" rx="5" fill="#94a3b8"/>
    <rect x="648" y="240" width="228" height="10" rx="5" fill="#cbd5e1"/>
    <rect x="648" y="264" width="192" height="10" rx="5" fill="#cbd5e1"/>
  </svg>`
)}`

export interface ProfileLinkItem {
  label: string
  url: string
}

export interface ProfileRecord {
  handle: string
  name: string
  bio: string
  links: ProfileLinkItem[]
  visibility: PageVisibilityValue
  picture: string | null
  banner: string | null
}

export const ME_ACCOUNT = {
  name: "Aiger Bergenov",
  handle: "aigerb",
  email: "aiger.bergenov@nu.edu.kz",
  telegramLinked: true,
  telegramHandle: "@aigerb",
  eventNotifications: true,
}

export const ME_PROFILE: ProfileRecord = {
  handle: ME_ACCOUNT.handle,
  name: ME_ACCOUNT.name,
  bio: "Building campus utilities and running competitive programming practice rounds on Tuesdays.",
  links: [
    { label: "GitHub", url: "https://github.com/aigerb" },
    { label: "Telegram", url: "https://t.me/aigerb" },
    { label: "aigerb.dev", url: "https://aigerb.dev" },
  ],
  visibility: "internal",
  picture: svgAvatar("#1d4ed8", "AB"),
  banner: svgBanner("#1e3a8a", "#0f766e"),
}

export interface PageRecord {
  id: string
  slug: string
  name: string
  description: string | null
  role: "owner" | "admin" | "other"
  visibility: PageVisibilityValue
  hasContent: boolean
  banner: string | null
}

export const MY_OWNED_PAGES: PageRecord[] = [
  {
    id: "p1",
    slug: "icpc-2026",
    name: "ICPC 2026",
    description:
      "Regional contest schedule, practice rounds, and team registration.",
    role: "owner",
    visibility: "public",
    hasContent: true,
    banner: svgBanner("#1d4ed8", "#0e7490", "ICPC 2026"),
  },
  {
    id: "p2",
    slug: "ds-notes",
    name: "Data Structures — Notes",
    description: "Lecture summaries, past exams, and weekly problem sets.",
    role: "owner",
    visibility: "internal",
    hasContent: true,
    banner: svgBanner("#0f766e", "#164e63"),
  },
  {
    id: "p3",
    slug: "robotics-lab",
    name: "Robotics Lab Draft",
    description: "Equipment inventory and lab safety checklist.",
    role: "owner",
    visibility: "private",
    hasContent: true,
    banner: svgBanner("#4338ca", "#7c3aed"),
  },
  {
    id: "p4",
    slug: "untitled-scratch",
    name: "Untitled Scratch Page",
    description: null,
    role: "owner",
    visibility: "private",
    hasContent: false,
    banner: null,
  },
]

export const SHARED_WITH_ME_PAGES: PageRecord[] = [
  {
    id: "s1",
    slug: "cyber-school",
    name: "Cyber School",
    description: "Two-week security bootcamp for beginners.",
    role: "admin",
    visibility: "public",
    hasContent: true,
    banner: svgBanner("#7c3aed", "#2563eb"),
  },
  {
    id: "s2",
    slug: "nu-ball",
    name: "NU Spring Ball",
    description: "Committee updates, ticket dates, and schedule.",
    role: "admin",
    visibility: "internal",
    hasContent: true,
    banner: svgBanner("#be123c", "#9d174d"),
  },
  {
    id: "s3",
    slug: "math-circle",
    name: "Math Circle",
    description: "Wednesday proof workshops and Olympiad warmups.",
    role: "admin",
    visibility: "public",
    hasContent: true,
    banner: svgBanner("#047857", "#0f766e"),
  },
]

export const COMMUNITY_PAGES: PageRecord[] = [
  {
    id: "c1",
    slug: "student-government",
    name: "Student Government",
    description: "Elections, open calls, and campus initiatives.",
    role: "other",
    visibility: "public",
    hasContent: true,
    banner: svgBanner("#0f766e", "#164e63"),
  },
  {
    id: "c2",
    slug: "ai-society",
    name: "AI Society",
    description: "Weekly paper readings, talks, and Thursday build nights.",
    role: "other",
    visibility: "public",
    hasContent: true,
    banner: svgBanner("#4338ca", "#7c3aed"),
  },
  {
    id: "c3",
    slug: "campus-contacts",
    name: "Campus Contacts",
    description: "Every office, helpdesk, and emergency number on campus.",
    role: "other",
    visibility: "public",
    hasContent: true,
    banner: svgBanner("#b45309", "#dc2626"),
  },
  {
    id: "c4",
    slug: "chess-club",
    name: "Chess Club",
    description: "Blitz nights every Tuesday in Library B.",
    role: "other",
    visibility: "internal",
    hasContent: true,
    banner: svgBanner("#7c2d12", "#a16207"),
  },
  {
    id: "c5",
    slug: "debate-union",
    name: "Debate Union",
    description: "Training schedules for Kazakh and English squads.",
    role: "other",
    visibility: "public",
    hasContent: true,
    banner: svgBanner("#831843", "#9d174d"),
  },
  {
    id: "c6",
    slug: "green-campus",
    name: "Green Campus",
    description: "Recycling stations and sustainability working groups.",
    role: "other",
    visibility: "internal",
    hasContent: true,
    banner: svgBanner("#166534", "#0f766e"),
  },
]

export const TAKEN_SLUGS = new Set<string>([
  "cv",
  ...MY_OWNED_PAGES.map((p) => p.slug),
  ...SHARED_WITH_ME_PAGES.map((p) => p.slug),
  ...COMMUNITY_PAGES.map((p) => p.slug),
])

export interface CuratedTemplateRecord {
  id: string
  slug: string
  name: string
  description: string | null
  thumbnail: string | null
  sortOrder: number
}

export const CURATED_TEMPLATES: CuratedTemplateRecord[] = [
  {
    id: "t1",
    slug: "student-club",
    name: "Student Club",
    description: "Hero banner, weekly meetings, and officer directory.",
    thumbnail: DEFAULT_TEMPLATE_BANNER,
    sortOrder: 1,
  },
  {
    id: "t2",
    slug: "academic-cv",
    name: "Academic CV",
    description: "Education, research interests, and publication links.",
    thumbnail: DEFAULT_TEMPLATE_BANNER,
    sortOrder: 2,
  },
  {
    id: "t3",
    slug: "link-hub",
    name: "Link Hub",
    description: "Compact header with grouped links for socials and projects.",
    thumbnail: DEFAULT_TEMPLATE_BANNER,
    sortOrder: 3,
  },
  {
    id: "t4",
    slug: "event-landing",
    name: "Event Landing",
    description: "Schedule timeline, venue details, and registration CTA.",
    thumbnail: DEFAULT_TEMPLATE_BANNER,
    sortOrder: 4,
  },
]

export const DISCOVER_PEOPLE: ProfileRecord[] = [
  ME_PROFILE,
  {
    handle: "aiza-t",
    name: "Aiza Tursyn",
    bio: "Optics lab researcher and peer tutor for PHYS 161.",
    links: [],
    visibility: "public",
    picture: svgAvatar("#be123c", "AT"),
    banner: svgBanner("#881337", "#be123c"),
  },
  {
    handle: "d-abdu",
    name: "Dastan Abdu",
    bio: "MUN secretariat and Model OSCE coordinator.",
    links: [],
    visibility: "public",
    picture: svgAvatar("#1e40af", "DA"),
    banner: svgBanner("#1e3a8a", "#2563eb"),
  },
  {
    handle: "m-sadykova",
    name: "Madina Sadykova",
    bio: "",
    links: [],
    visibility: "internal",
    picture: null,
    banner: null,
  },
  {
    handle: "a-qossymova",
    name: "Aigerim Qossymova",
    bio: "Parliamentary debate coach and student academic rights adviser.",
    links: [],
    visibility: "public",
    picture: svgAvatar("#6d28d9", "AQ"),
    banner: svgBanner("#4c1d95", "#7c3aed"),
  },
  {
    handle: "k-yesset",
    name: "Kamila Yesset",
    bio: "Editorial posters, campus wayfinding, and NU Spring Ball team.",
    links: [],
    visibility: "public",
    picture: svgAvatar("#0e7490", "KY"),
    banner: svgBanner("#155e75", "#0d9488"),
  },
  {
    handle: "g-omarova",
    name: "Gulnara Omarova",
    bio: "Student senate minutes, resolutions, and campus town halls.",
    links: [],
    visibility: "internal",
    picture: svgAvatar("#0f766e", "GO"),
    banner: null,
  },
  {
    handle: "z-kozybayev",
    name: "Zhansultan Kozybayev",
    bio: "Private profile.",
    links: [],
    visibility: "private",
    picture: null,
    banner: null,
  },
]

const MY_RAIL_ITEMS: RailItem[] = [
  {
    id: "profile",
    label: "Profile",
    icon: UserIcon,
    href: "?c=my-u-aigerb",
  },
  {
    id: "people",
    label: "People",
    icon: UsersIcon,
    href: "?c=my-people",
  },
  {
    id: "pages",
    label: "Pages",
    icon: FileTextIcon,
    href: "?c=my-pages",
  },
]

export function MyHostShell({
  activeSection,
  signedIn,
  gated = false,
  onSignOut,
  onSignIn,
  children,
}: {
  activeSection: MySection
  signedIn: boolean
  gated?: boolean
  onSignOut?: () => void
  onSignIn?: () => void
  children: ReactNode
}) {
  const railItems = signedIn
    ? MY_RAIL_ITEMS
    : MY_RAIL_ITEMS.filter((item) => item.id !== "profile")

  return (
    <div className="flex min-h-full flex-col bg-background">
      <SiteHeader
        brand="My Nuspace"
        centered
        logoHref="?c=my-u-aigerb"
        rail={
          <SidebarSheet
            items={railItems}
            activeId={activeSection}
            footerItems={FOOTER_LINKS}
            brand="My Nuspace"
            trigger={
              <Button
                variant="ghost"
                size="icon-sm"
                className="md:hidden"
                aria-label="Open sections"
              >
                <MenuIcon aria-hidden />
              </Button>
            }
          />
        }
        account={
          signedIn ? { name: ME_ACCOUNT.name, handle: ME_ACCOUNT.handle } : null
        }
        accountHref="?c=my-u-aigerb"
        onSignOut={onSignOut}
      />

      <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 gap-6 px-4 sm:px-6 md:gap-8">
        <SidebarRail
          items={railItems}
          activeId={activeSection}
          footerItems={FOOTER_LINKS}
          centered
        />

        {signedIn || !gated ? (
          <main className="min-w-0 flex-1 py-6">{children}</main>
        ) : (
          <main className="flex min-w-0 flex-1 items-center justify-center py-6">
            <Empty className="max-w-md border border-dashed">
              <EmptyHeader>
                <EmptyTitle>Sign in to continue</EmptyTitle>
                <EmptyDescription>
                  Sign in with your NU account to manage your Profile, create
                  Pages, and update your settings.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={onSignIn}>
                  <LogInIcon aria-hidden />
                  Sign in
                </Button>
              </EmptyContent>
            </Empty>
          </main>
        )}
      </div>
    </div>
  )
}

/**
 * Logo-free Page card (3:1 banner matching 1200×400, name, description, optional actions).
 * Opens `/p/<slug>` in a new tab by default.
 */
export function ExternalPageCard({
  page,
  showVisibility = false,
  interactive = true,
  actions,
}: {
  page: PageRecord
  showVisibility?: boolean
  interactive?: boolean
  actions?: ReactNode
}) {
  const body = (
    <>
      <div className="aspect-3/1 bg-page/10">
        <ResilientImage
          src={page.banner}
          alt={`${page.name} banner`}
          containerClassName="size-full"
          fallback={<span className="block size-full bg-page/10" aria-hidden />}
        />
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="min-w-0 truncate font-semibold">{page.name}</h3>
          {showVisibility ? (
            <Badge variant="outline" className="shrink-0">
              {visibilityLabel(page.visibility)}
            </Badge>
          ) : null}
        </div>

        {page.description ? (
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {page.description}
          </p>
        ) : null}
      </div>
    </>
  )

  return (
    <Card className="h-full gap-0 p-0 transition-shadow duration-(--duration-fast) hover:shadow-md">
      {interactive ? (
        <a
          href="?c=my-p-icpc-2026"
          target="_blank"
          rel="noreferrer"
          className="flex h-full flex-col focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {body}
        </a>
      ) : (
        <div className="flex h-full flex-col">{body}</div>
      )}

      {actions ? (
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
          {actions}
        </div>
      ) : null}
    </Card>
  )
}

export type CreateSource =
  | { kind: "blank" }
  | { kind: "template"; template: CuratedTemplateRecord }
  | { kind: "page"; page: PageRecord }

function slugifyName(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
}

export function CreatePageDialog({
  open,
  onOpenChange,
  source,
  ownerHandle = ME_ACCOUNT.handle,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  source: CreateSource | null
  ownerHandle?: string
}) {
  const initialName =
    source?.kind === "template"
      ? source.template.name
      : source?.kind === "page"
        ? `${source.page.name} Copy`
        : ""

  const initialSlug =
    source?.kind === "template"
      ? `${ownerHandle}-${source.template.slug}`
      : source?.kind === "page"
        ? `${ownerHandle}-${source.page.slug}`
        : ""

  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState("")
  const [slug, setSlug] = useState(initialSlug)
  const [slugEdited, setSlugEdited] = useState(Boolean(initialSlug))
  const [visibility, setVisibility] = useState<PageVisibilityValue>("public")
  const [createdSlug, setCreatedSlug] = useState<string | null>(null)

  const normalizedSlug = slug.trim().toLowerCase()
  const isReserved = MY_RESERVED_WORDS.includes(normalizedSlug)
  const isTaken = TAKEN_SLUGS.has(normalizedSlug)
  const isPatternValid =
    normalizedSlug.length >= 3 &&
    normalizedSlug.length <= 50 &&
    SLUG_PATTERN.test(normalizedSlug)

  let slugError: string | null = null
  if (normalizedSlug.length > 0) {
    if (normalizedSlug.length < 3 || normalizedSlug.length > 50) {
      slugError = "Slug must be 3–50 characters."
    } else if (!SLUG_PATTERN.test(normalizedSlug)) {
      slugError = "Use lowercase letters, digits, and single hyphens."
    } else if (isReserved) {
      slugError = `"${normalizedSlug}" is reserved.`
    } else if (isTaken) {
      slugError = `"${normalizedSlug}" is already taken.`
    }
  }

  const handleCandidate = `${ownerHandle}-${normalizedSlug}`.slice(0, 50)
  const suggestions = isTaken
    ? [
        !TAKEN_SLUGS.has(handleCandidate) &&
        !MY_RESERVED_WORDS.includes(handleCandidate)
          ? handleCandidate
          : null,
        `${normalizedSlug}-2`,
      ].filter((value): value is string => Boolean(value))
    : []

  const canSubmit =
    name.trim().length > 0 && isPatternValid && !isReserved && !isTaken

  const modeSummary =
    source?.kind === "template"
      ? `Starts with "${source.template.name}" starter blocks and copy.`
      : source?.kind === "page"
        ? `Copies layout from "${source.page.name}" with authored content cleared.`
        : "Starts with an empty canvas."

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create Page</DialogTitle>
          <DialogDescription>{modeSummary}</DialogDescription>
        </DialogHeader>

        {createdSlug ? (
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-4">
              <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-success" />
              <div className="space-y-1 text-sm">
                <p className="font-medium text-foreground">
                  Created my.nuspace.kz/p/{createdSlug}
                </p>
                <p className="text-muted-foreground">
                  Opens directly in the Page editor.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button
                nativeButton={false}
                render={<a href="?c=p-icpc-2026-editor" />}
              >
                Open Editor
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <Field>
              <FieldLabel htmlFor="create-page-name">Name</FieldLabel>
              <Input
                id="create-page-name"
                value={name}
                placeholder="Page name"
                onChange={(event) => {
                  const next = event.target.value
                  setName(next)
                  if (!slugEdited) {
                    setSlug(slugifyName(next))
                  }
                }}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="create-page-description">
                Description{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </FieldLabel>
              <Textarea
                id="create-page-description"
                value={description}
                rows={2}
                maxLength={300}
                placeholder="Shown on Page cards and link previews."
                onChange={(event) => setDescription(event.target.value)}
              />
            </Field>

            <Field data-invalid={Boolean(slugError)}>
              <FieldLabel htmlFor="create-page-slug">Address</FieldLabel>
              <div className="flex items-center overflow-hidden rounded-lg border border-input bg-transparent focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                <span className="shrink-0 border-r border-input bg-muted px-2.5 py-2 text-xs text-muted-foreground sm:text-sm">
                  my.nuspace.kz/p/
                </span>
                <input
                  id="create-page-slug"
                  value={slug}
                  placeholder="slug"
                  aria-invalid={Boolean(slugError)}
                  className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
                  onChange={(event) => {
                    setSlugEdited(true)
                    setSlug(event.target.value.toLowerCase())
                  }}
                />
              </div>

              {slugError ? <FieldError>{slugError}</FieldError> : null}

              {suggestions.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">
                    Available:
                  </span>
                  {suggestions.map((suggestion) => (
                    <Button
                      key={suggestion}
                      type="button"
                      size="xs"
                      variant="secondary"
                      onClick={() => {
                        setSlugEdited(true)
                        setSlug(suggestion)
                      }}
                    >
                      {suggestion}
                    </Button>
                  ))}
                </div>
              ) : null}
            </Field>

            <Field>
              <FieldLabel htmlFor="create-page-visibility">
                Visibility
              </FieldLabel>
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-muted-foreground">
                  Who can open this Page.
                </span>
                <VisibilityPicker
                  value={visibility}
                  onValueChange={setVisibility}
                  idPrefix="create-page-visibility"
                />
              </div>
            </Field>

            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                disabled={!canSubmit}
                onClick={() => setCreatedSlug(normalizedSlug)}
              >
                Create
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function EditAvatarDialog({
  open,
  onOpenChange,
  current,
  initials,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  current: string | null
  initials: string
  onSave: (next: string | null) => void
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [draft, setDraft] = useState<string | null>(current)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [objectUrl])

  const pickFile = (file: File | undefined) => {
    if (!file) return
    const problem = validateImage(file)
    if (problem) {
      setError(problem)
      return
    }
    setError(null)
    const nextUrl = URL.createObjectURL(file)
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    setObjectUrl(nextUrl)
    setDraft(nextUrl)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit profile photo</DialogTitle>
          <DialogDescription>
            Recommended: 400 × 400 px (1:1). Other sizes are center-cropped to
            fit.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4 py-2">
          <div className="size-28 overflow-hidden rounded-full border border-border bg-page/10">
            <ResilientImage
              src={draft}
              alt="Avatar preview"
              containerClassName="size-full rounded-full"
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
          </div>

          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(",")}
            className="sr-only"
            aria-label="Choose profile photo"
            onChange={(event) => {
              pickFile(event.target.files?.[0])
              event.target.value = ""
            }}
          />

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
            >
              <UploadIcon aria-hidden />
              Upload photo
            </Button>
            {draft ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setError(null)
                  setDraft(null)
                }}
              >
                <Trash2Icon aria-hidden />
                Remove
              </Button>
            ) : null}
          </div>

          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onSave(draft)
              onOpenChange(false)
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function EditBannerDialog({
  open,
  onOpenChange,
  current,
  description = "Recommended: 1200 × 400 px (3:1). Other sizes are center-cropped to fit.",
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  current: string | null
  description?: string
  onSave: (next: string | null) => void
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [draft, setDraft] = useState<string | null>(current)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [objectUrl])

  const pickFile = (file: File | undefined) => {
    if (!file) return
    const problem = validateImage(file)
    if (problem) {
      setError(problem)
      return
    }
    setError(null)
    const nextUrl = URL.createObjectURL(file)
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    setObjectUrl(nextUrl)
    setDraft(nextUrl)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit banner</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="aspect-3/1 w-full overflow-hidden rounded-lg border border-border bg-page/10">
            <ResilientImage
              src={draft}
              alt="Banner preview"
              containerClassName="size-full"
              eager
              fallback={
                <span
                  aria-hidden
                  className="grid size-full place-items-center bg-page/10 text-xs text-muted-foreground"
                >
                  No banner
                </span>
              }
            />
          </div>

          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(",")}
            className="sr-only"
            aria-label="Choose banner image"
            onChange={(event) => {
              pickFile(event.target.files?.[0])
              event.target.value = ""
            }}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
            >
              <UploadIcon aria-hidden />
              Upload image
            </Button>
            {draft ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setError(null)
                  setDraft(null)
                }}
              >
                <Trash2Icon aria-hidden />
                Remove
              </Button>
            ) : null}
          </div>

          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onSave(draft)
              onOpenChange(false)
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
