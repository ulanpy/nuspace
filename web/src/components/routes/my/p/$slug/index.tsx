import { useEffect } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useSuspenseQuery } from "@tanstack/react-query"
import { PaletteIcon, SettingsIcon } from "lucide-react"
import { toast } from "sonner"

import logoUrl from "@/assets/nuspace_logo.svg"

import type { AdminRedemptionOutcome } from "@/routes/_app/_account/my/p/$slug"
import { PageRenderer } from "@/components/shared/page-editor/components/page-renderer"
import { Button } from "@/components/ui/button"
import { pageDetailQueryOptions } from "@/lib/pages"

const REDEMPTION_MESSAGES = {
  granted: (name: string) => `You're now an admin of ${name}.`,
  already_admin: (name: string) => `You're already an admin of ${name}.`,
  already_owner: (name: string) => `You own ${name}.`,
} as const

export function PageViewScreen({
  slug,
  hasAdminToken,
  redemption,
}: {
  slug: string
  hasAdminToken: boolean
  redemption?: AdminRedemptionOutcome
}) {
  const { data: page } = useSuspenseQuery(pageDetailQueryOptions(slug))
  const navigate = useNavigate()
  const { can_edit: canEdit } = page.permissions

  useEffect(() => {
    if (!hasAdminToken) return
    if (redemption?.kind === "accepted") {
      toast.success(REDEMPTION_MESSAGES[redemption.status](page.name))
    } else if (redemption?.kind === "error") {
      toast.error(redemption.message)
    }
    void navigate({
      to: "/my/p/$slug",
      params: { slug },
      search: {},
      replace: true,
    })
  }, [hasAdminToken, navigate, page.name, redemption, slug])

  return (
    <article className="relative min-h-svh bg-background">
      {canEdit ? (
        <div
          aria-label="Page author controls"
          className="fixed top-4 right-4 z-40 flex items-center gap-1 rounded-panel border border-border bg-card/95 p-1 shadow-sm backdrop-blur-sm"
        >
          <Button
            size="icon-sm"
            variant="ghost"
            className="rounded-control"
            aria-label="My Nuspace"
            title="My Nuspace"
            nativeButton={false}
            render={<Link to="/my" />}
          >
            <img src={logoUrl} alt="" aria-hidden className="size-4" />
          </Button>
          <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
          <Button
            size="sm"
            variant="ghost"
            className="rounded-control"
            nativeButton={false}
            render={<Link to="/my/p/$slug/edit" params={{ slug }} />}
          >
            <PaletteIcon aria-hidden />
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="rounded-control"
            nativeButton={false}
            render={<Link to="/my/p/$slug/settings" params={{ slug }} />}
          >
            <SettingsIcon aria-hidden />
            Settings
          </Button>
        </div>
      ) : null}

      <PageRenderer data={page.page_content ?? {}} />
    </article>
  )
}
