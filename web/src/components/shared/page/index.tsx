import type { ReactNode } from "react"

import {
  PageHeader,
  type PageHeaderBack,
} from "@/components/shared/page/header"
import { cn } from "@/lib/utils"

interface PageProps {
  /** Omit on a page that brings its own heading, e.g. the landing hero. */
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  /** Replaces the site tile left of the title. See `PageHeader`'s `media`. */
  media?: ReactNode
  /** Hide the site tile left of the title. Defaults to shown. */
  mark?: boolean
  /** A small back link above the title, to the parent screen. */
  back?: PageHeaderBack
  /**
   * `prose` caps the body at `max-w-3xl` for pages that are read rather than
   * scanned, and centres that column. `wide` caps the outer box at `max-w-7xl`
   * (default). `full` spans the full viewport width (e.g. Schedule builder).
   */
  width?: "wide" | "prose" | "full"
  /** Extra classes for the header box. */
  headerClassName?: string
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
  actions,
  media,
  mark,
  back,
  width = "wide",
  headerClassName,
  className,
  children,
}: PageProps) {
  // `media` and `back` count: a page whose only header content is an avatar or a back link has a header.
  const hasHeader = Boolean(title ?? description ?? actions ?? media ?? back)
  const column = width === "prose" && "mx-auto max-w-3xl"

  return (
    <div
      className={cn(
        "mx-auto w-full",
        width !== "full" && "max-w-7xl",
        className
      )}
    >
      {hasHeader && (
        <PageHeader
          title={title}
          description={description}
          actions={actions}
          media={media}
          mark={mark}
          back={back}
          className={cn(headerClassName, column)}
        />
      )}
      <div className={cn("space-y-6", hasHeader && "mt-6", column)}>
        {children}
      </div>
    </div>
  )
}
