import type { ReactNode } from "react"

import { PageHeader } from "@/components/shared/page/header"
import { cn } from "@/lib/utils"

interface PageProps {
  /** Omit on a page that brings its own heading, e.g. the landing hero. */
  title?: ReactNode
  description?: ReactNode
  eyebrow?: ReactNode
  actions?: ReactNode
  /** Drawn to the left of the title block. See `PageHeader`'s `media`. */
  media?: ReactNode
  /**
   * `prose` caps the body at `max-w-3xl` for pages that are read rather than
   * scanned, and centres that column. `wide` leaves the body uncapped inside
   * the box.
   */
  width?: "wide" | "prose"
  /** For the centred header on the public pages; nothing else needs it. */
  headerClassName?: string
  headerGap?: "compact" | "default"
  className?: string
  children: ReactNode
}

/**
 * A page: the box, the header, and the body.
 *
 * The box is *always* `max-w-7xl` and only the body is capped. Two pages
 * used to ship their own width for the whole thing, so two pages of the same
 * kind had different left edges and the header on a `prose` page sat 30rem
 * further left than the header above the list next to it. The title always
 * spans the full box; capping the body keeps the reading measure without moving
 * the page's face.
 *
 * A `prose` page centres its column — header included, so the title does not
 * hang off to the left of the text it belongs to. On a screen narrower than the
 * box that centring is a no-op; it only moves the reading column off the left
 * edge of a very wide screen.
 *
 * The gap below the header lives here too.
 *
 * A page never sets padding: the site shell (`layouts/site`) owns that, which
 * is why a page cannot accidentally end up padded twice.
 */
export function Page({
  title,
  description,
  eyebrow,
  actions,
  media,
  width = "wide",
  headerClassName,
  headerGap = "default",
  className,
  children,
}: PageProps) {
  // `media` counts: a page whose only header content is an avatar has a header.
  const hasHeader = Boolean(title ?? description ?? eyebrow ?? actions ?? media)
  const column = width === "prose" && "mx-auto max-w-3xl"

  return (
    <div className={cn("mx-auto w-full max-w-7xl", className)}>
      {hasHeader && (
        <PageHeader
          title={title}
          description={description}
          eyebrow={eyebrow}
          actions={actions}
          media={media}
          className={cn(headerClassName, column)}
        />
      )}
      <div
        className={cn(
          "space-y-6",
          hasHeader && (headerGap === "compact" ? "mt-2" : "mt-6"),
          column
        )}
      >
        {children}
      </div>
    </div>
  )
}
