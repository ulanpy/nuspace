import type { ReactNode } from "react"
import { Link, type LinkProps } from "@tanstack/react-router"
import { ArrowLeftIcon } from "lucide-react"

import { SiteMark } from "@/components/shared/site-mark"
import { cn } from "@/lib/utils"

export interface PageHeaderBack {
  label: string
  to: LinkProps["to"]
  params?: LinkProps["params"]
  search?: LinkProps["search"]
}

interface PageHeaderProps {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  /**
   * Drawn to the left of the title in place of the site tile.
   *
   * The caller's own node rather than a variant: `/account` wants a circular
   * `Avatar` that sizes itself, and a fixed-size box for the caller to fill is
   * what once cropped a `size-12` image inside a `size-10` clipper.
   */
  media?: ReactNode
  /** Set to false to drop the site tile, e.g. on a page that is only prose. */
  mark?: boolean
  /** A small link above the title that returns to the parent screen. */
  back?: PageHeaderBack
  className?: string
}

/**
 * The one header: back link, then tile and title, then description, with
 * actions to the right on `sm+` and below the text on mobile.
 */
export function PageHeader({
  title,
  description,
  actions,
  media,
  mark = true,
  back,
  className,
}: PageHeaderProps) {
  const lead = media ?? (mark && title ? <SiteMark /> : null)

  return (
    <header
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div className="min-w-0 flex-1">
        {back && (
          <Link
            to={back.to}
            params={back.params}
            search={back.search}
            className="mb-3 inline-flex items-center gap-1 rounded-control text-meta text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ArrowLeftIcon className="size-4" aria-hidden />
            {back.label}
          </Link>
        )}
        {(lead || title) && (
          <div className="flex items-center gap-3">
            {lead}
            {title && (
              <h1 className="min-w-0 text-headline sm:text-display">{title}</h1>
            )}
          </div>
        )}
        {description && (
          <div className="mt-2 max-w-prose text-body text-muted-foreground">
            {description}
          </div>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  )
}
