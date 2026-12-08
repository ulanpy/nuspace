import { useEffect } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useSuspenseQuery } from "@tanstack/react-query"
import { PencilIcon, SettingsIcon } from "lucide-react"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import { PageRenderer } from "@/components/shared/page-editor/components/page-renderer"
import { Button } from "@/components/ui/button"
import { pageDetailQueryOptions, useAcceptPageAdminLink } from "@/lib/pages"

const REDEMPTION_MESSAGES = {
  granted: (name: string) => `You're now an admin of ${name}.`,
  already_admin: (name: string) => `You're already an admin of ${name}.`,
  already_owner: (name: string) => `You own ${name}.`,
} as const

export function PageViewScreen({
  slug,
  adminToken,
}: {
  slug: string
  adminToken?: string
}) {
  const { data: page } = useSuspenseQuery(pageDetailQueryOptions(slug))
  const navigate = useNavigate()
  const acceptAdminLink = useAcceptPageAdminLink()
  const { can_edit: canEdit } = page.permissions

  useEffect(() => {
    const token = adminToken
    if (!token) return
    acceptAdminLink.mutate(token, {
      onSuccess: (result) => {
        toast.success(REDEMPTION_MESSAGES[result.status](page.name))
        void navigate({
          to: "/my/p/$slug",
          params: { slug },
          search: {},
          replace: true,
        })
      },
      onError: (error) => {
        toast.error(
          apiErrorMessage(error, "This admin link is no longer valid.")
        )
        void navigate({
          to: "/my/p/$slug",
          params: { slug },
          search: {},
          replace: true,
        })
      },
    })
    // Run once per page load when an admin-invite token is present.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <article className="relative min-h-svh bg-background">
      {canEdit ? (
        <div
          aria-label="Page author controls"
          className="fixed right-4 bottom-4 z-40 flex items-center gap-1 rounded-full border bg-card/95 p-1 shadow-sm backdrop-blur-sm"
        >
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
            nativeButton={false}
            render={<Link to="/my/p/$slug/edit" params={{ slug }} />}
          >
            <PencilIcon aria-hidden />
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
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
