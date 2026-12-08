import { Link } from "@tanstack/react-router"
import { EyeIcon, PaletteIcon } from "lucide-react"

import type { PageSettingsSearch } from "@/routes/_app/_account/my/p/$slug/settings"
import { AdminControls } from "@/components/routes/my/p/$slug/settings/admin-controls"
import { GeneralSettings } from "@/components/routes/my/p/$slug/settings/general"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCurrentUser } from "@/hooks/use-session"
import type { Page as PageEntity } from "@/lib/pages"

interface PageSettingsProps {
  page: PageEntity
  search: PageSettingsSearch
  onSearchChange: (
    updater: (previous: PageSettingsSearch) => PageSettingsSearch
  ) => void
}

export function PageSettingsScreen({
  page,
  search,
  onSearchChange,
}: PageSettingsProps) {
  const me = useCurrentUser()
  const { slug } = page

  return (
    <>
      <Breadcrumb className="mb-3">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink
              render={
                <Link to="/my/u/$handle" params={{ handle: me.handle }} />
              }
            >
              Profile
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Page Settings</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <Page
        title="Page Settings"
        description={`${page.name} · /p/${slug}`}
        actions={
          <>
            <PageAction
              icon={EyeIcon}
              variant="secondary"
              to="/my/p/$slug"
              params={{ slug }}
            >
              View page
            </PageAction>
            <PageAction
              icon={PaletteIcon}
              to="/my/p/$slug/edit"
              params={{ slug }}
            >
              Edit page
            </PageAction>
          </>
        }
      >
        <Tabs
          value={search.tab}
          onValueChange={(tab) => {
            onSearchChange((previous) => ({
              ...previous,
              tab: tab === "admin-controls" ? "admin-controls" : "general",
            }))
          }}
        >
          <TabsList variant="line" aria-label="Page settings sections">
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="admin-controls">Admin controls</TabsTrigger>
          </TabsList>
        </Tabs>

        {search.tab === "general" ? (
          <GeneralSettings page={page} />
        ) : (
          <AdminControls
            page={page}
            search={search}
            onSearchChange={onSearchChange}
          />
        )}
      </Page>
    </>
  )
}
