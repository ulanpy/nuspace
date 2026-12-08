import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"

import { selectMedia, type Media } from "@/lib/media"
import type { PageVisibilityValue } from "@/lib/pages"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { visibilityLabel } from "@/components/shared/pages/visibilities"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"

export interface ExternalPageCardItem {
  slug: string
  name: string
  description?: string | null
  visibility?: PageVisibilityValue
  media?: readonly Media[]
  banner?: string | null
}

/**
 * Logo-free Page card with a 3:1 banner, title, optional visibility badge,
 * optional description, and optional footer actions. Opens `/p/<slug>` in a
 * new tab when `interactive` is true.
 */
export function ExternalPageCard({
  page,
  showVisibility = false,
  interactive = true,
  actions,
}: {
  page: ExternalPageCardItem
  showVisibility?: boolean
  interactive?: boolean
  actions?: ReactNode
}) {
  const bannerUrl =
    page.banner ?? selectMedia(page.media ?? [], "banner")?.url ?? null

  const body = (
    <>
      <div className="aspect-3/1 bg-page/10">
        <ResilientImage
          src={bannerUrl}
          alt={`${page.name} banner`}
          containerClassName="size-full"
          fallback={<span className="block size-full bg-page/10" aria-hidden />}
        />
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="min-w-0 truncate font-semibold">{page.name}</h3>
          {showVisibility && page.visibility ? (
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
        <Link
          to="/my/p/$slug"
          params={{ slug: page.slug }}
          target="_blank"
          rel="noreferrer"
          className="flex h-full flex-col focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {body}
        </Link>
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
