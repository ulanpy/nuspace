import { useNavigate } from "@tanstack/react-router"

import type { PageSettingsSearch } from "@/routes/_app/_account/my/p/$slug/settings"
import { AdminAccessLink } from "@/components/routes/my/p/$slug/settings/components/admin-access-link"
import { AdminsTable } from "@/components/routes/my/p/$slug/settings/components/admins-table"
import { SettingsSection } from "@/components/shared/settings/settings-section"
import { useCurrentUser, usePermissions } from "@/hooks/use-session"
import { pageOwnership, type Page as PageEntity } from "@/lib/pages"

export function AdminControls({
  page,
  search,
  onSearchChange,
}: {
  page: PageEntity
  search: PageSettingsSearch
  onSearchChange: (
    updater: (previous: PageSettingsSearch) => PageSettingsSearch
  ) => void
}) {
  const me = useCurrentUser()
  const { isAdmin } = usePermissions()
  const navigate = useNavigate()

  const isCurrentUserOwner = pageOwnership(page, me.sub) === "owner"
  const canManageAdmins = page.permissions.can_manage_admins

  return (
    <>
      {page.permissions.can_view_admin_link ? (
        <SettingsSection title="Admin access link">
          <AdminAccessLink slug={page.slug} />
        </SettingsSection>
      ) : null}

      <SettingsSection
        title="Admins"
        description="People who can edit this page, design it and manage its events."
      >
        <AdminsTable
          slug={page.slug}
          search={search}
          onSearchChange={onSearchChange}
          owner={{
            sub: page.owner_user?.sub ?? "",
            name: page.owner_user?.name ?? "",
            surname: page.owner_user?.surname ?? "",
            picture: page.owner_user?.picture ?? null,
          }}
          me={{
            sub: me.sub,
            name: me.name,
            surname: me.family_name,
            picture: me.picture ?? null,
          }}
          isSiteAdmin={isAdmin}
          canManageAdmins={canManageAdmins}
          isCurrentUserOwner={isCurrentUserOwner}
          onOwnershipTransferredAway={() => {
            void navigate({ to: "/my/p/$slug", params: { slug: page.slug } })
          }}
        />
      </SettingsSection>
    </>
  )
}
