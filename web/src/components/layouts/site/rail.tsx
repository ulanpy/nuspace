import { Fragment, useState } from "react"
import { Link } from "@tanstack/react-router"
import { MenuIcon } from "lucide-react"

import logoUrl from "@/assets/nuspace_logo.svg"
import { ExternalLink } from "@/components/shared/external-link"
import { SUPPORT_TELEGRAM } from "@/components/shared/support"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import type { CurrentUser } from "@/lib/user"
import { cn } from "@/lib/utils"
import type { RailSection } from "./types"

const ROW_BASE_CLASS =
  "flex min-h-10 items-center gap-3 rounded-control px-3 py-2 text-body font-medium transition-[background-color,color] duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"

const ROW_DEFAULT_CLASS = cn(
  ROW_BASE_CLASS,
  "text-muted-foreground hover:bg-accent hover:text-foreground data-[status=active]:bg-selected data-[status=active]:font-semibold data-[status=active]:text-selected-foreground data-[status=active]:hover:bg-selected data-[status=active]:hover:text-selected-foreground"
)

const ROW_FORCED_ACTIVE_CLASS = cn(
  ROW_BASE_CLASS,
  "bg-selected font-semibold text-selected-foreground"
)

const ROW_DISABLED_CLASS = cn(
  ROW_BASE_CLASS,
  "cursor-not-allowed text-muted-foreground opacity-55"
)

const FOOTER_LINKS = [
  { label: "About", to: "/about" },
  { label: "Privacy", to: "/privacy" },
  { label: "Terms", to: "/terms" },
] as const

function RailFooterNav() {
  return (
    <nav
      aria-label="Footer"
      className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-4 text-meta text-muted-foreground"
    >
      {FOOTER_LINKS.map((item, index) => (
        <span key={item.label} className="flex items-center gap-2">
          {index > 0 ? <span aria-hidden>·</span> : null}
          <Link
            to={item.to}
            className="rounded-tile hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {item.label}
          </Link>
        </span>
      ))}
      <span className="basis-full">
        <ExternalLink href={SUPPORT_TELEGRAM.href} hideIcon>
          Report a bug
        </ExternalLink>
      </span>
    </nav>
  )
}

function RailRow({
  section,
  user,
  activeSection,
  onNavigate,
}: {
  section: RailSection
  user: CurrentUser | null
  activeSection?: string | null
  onNavigate?: () => void
}) {
  const {
    label,
    icon: Icon,
    trailing: Trailing,
    badge: Badge,
    badgeText,
  } = section
  const isForcedActive =
    activeSection !== undefined &&
    section.id !== undefined &&
    section.id === activeSection

  const linkTargetProps = section.newTab
    ? ({ target: "_blank", rel: "noopener noreferrer" } as const)
    : {}

  const content = (
    <>
      <Icon className="size-5 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
      {section.newTab ? (
        <span className="sr-only"> (opens in new tab)</span>
      ) : null}
      {Badge ? (
        <span className="ml-auto">
          <Badge />
        </span>
      ) : null}
      {badgeText ? (
        <span className="ml-auto text-caption text-muted-foreground">
          {badgeText}
        </span>
      ) : null}
      {Trailing ? (
        <Trailing
          className="ml-auto size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
      ) : null}
    </>
  )

  if (section.disabled) {
    return (
      <div aria-disabled="true" className={ROW_DISABLED_CLASS}>
        {content}
      </div>
    )
  }

  if (section.href !== undefined) {
    return (
      <a
        href={section.href}
        {...linkTargetProps}
        onClick={onNavigate}
        aria-current={isForcedActive ? "page" : undefined}
        className={isForcedActive ? ROW_FORCED_ACTIVE_CLASS : ROW_DEFAULT_CLASS}
      >
        {content}
      </a>
    )
  }

  if (section.linkProps !== undefined) {
    const resolved = section.linkProps(user)
    return (
      <Link
        {...resolved}
        {...linkTargetProps}
        activeOptions={{ exact: section.exact ?? false, includeSearch: false }}
        onClick={onNavigate}
        aria-current={isForcedActive ? "page" : undefined}
        className={isForcedActive ? ROW_FORCED_ACTIVE_CLASS : ROW_DEFAULT_CLASS}
      >
        {content}
      </Link>
    )
  }

  return (
    <Link
      to={section.to}
      {...linkTargetProps}
      activeOptions={{ exact: section.exact ?? false, includeSearch: false }}
      onClick={onNavigate}
      aria-current={isForcedActive ? "page" : undefined}
      className={isForcedActive ? ROW_FORCED_ACTIVE_CLASS : ROW_DEFAULT_CLASS}
    >
      {content}
    </Link>
  )
}

function RailNav({
  sections,
  user,
  activeSection,
  onNavigate,
}: {
  sections: readonly RailSection[]
  user: CurrentUser | null
  activeSection?: string | null
  onNavigate?: () => void
}) {
  return (
    <nav className="flex flex-col gap-1" aria-label="Sections">
      {sections.map((section) => (
        <Fragment key={section.id ?? section.label}>
          {section.dividerBefore ? (
            <hr className="my-2 border-0 border-t border-border" />
          ) : null}
          <RailRow
            section={section}
            user={user}
            activeSection={activeSection}
            onNavigate={onNavigate}
          />
        </Fragment>
      ))}
    </nav>
  )
}

/**
 * The host's sections beside the content, from `md` up.
 */
export function Rail({
  sections,
  user,
  activeSection,
  centered = false,
  footerInRail = false,
}: {
  sections: readonly RailSection[]
  user: CurrentUser | null
  activeSection?: string | null
  centered?: boolean
  footerInRail?: boolean
}) {
  if (centered) {
    return (
      <aside className="hidden w-48 shrink-0 bg-transparent md:block">
        <div className="sticky top-14 flex h-[calc(100svh-3.5rem)] flex-col overflow-y-auto py-6">
          <RailNav
            sections={sections}
            user={user}
            activeSection={activeSection}
          />
          {footerInRail ? <RailFooterNav /> : null}
        </div>
      </aside>
    )
  }

  return (
    <aside className="hidden w-56 shrink-0 border-r border-border bg-sidebar md:block">
      <div className="sticky top-14 flex h-[calc(100svh-3.5rem)] flex-col overflow-y-auto p-3">
        <RailNav
          sections={sections}
          user={user}
          activeSection={activeSection}
        />
        {footerInRail ? <RailFooterNav /> : null}
      </div>
    </aside>
  )
}

/**
 * The same sections as a sheet from the header's burger, below `md` where
 * there is no room for the rail. Choosing a section closes it.
 */
export function RailSheet({
  sections,
  user,
  activeSection,
  brand = "Nuspace",
  footerInRail = false,
  alwaysShow = false,
}: {
  sections: readonly RailSection[]
  user: CurrentUser | null
  activeSection?: string | null
  brand?: string
  footerInRail?: boolean
  alwaysShow?: boolean
}) {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn("size-10 sm:size-8", !alwaysShow && "md:hidden")}
            aria-label="Open sections"
          >
            <MenuIcon className="size-5" aria-hidden />
          </Button>
        }
      />
      <SheetContent
        side="left"
        className="flex w-64 flex-col gap-0 bg-sidebar p-0 text-sidebar-foreground"
      >
        <SheetTitle className="sr-only">Sections</SheetTitle>
        <div className="flex h-14 shrink-0 items-center gap-2 px-4">
          <img src={logoUrl} alt="" aria-hidden className="size-6" />
          <span className="text-title">{brand}</span>
        </div>
        <div className="flex flex-1 flex-col overflow-y-auto p-2">
          <RailNav
            sections={sections}
            user={user}
            activeSection={activeSection}
            onNavigate={() => {
              setOpen(false)
            }}
          />
          {footerInRail ? <RailFooterNav /> : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
