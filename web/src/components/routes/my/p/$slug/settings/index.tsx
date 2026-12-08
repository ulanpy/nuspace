import { Link } from "@tanstack/react-router"
import { useSuspenseQuery } from "@tanstack/react-query"
import { ArrowLeftIcon, PaletteIcon } from "lucide-react"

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
import { pageDetailQueryOptions } from "@/lib/pages"

interface PageSettingsProps {
  slug: string
  search: PageSettingsSearch
  onSearchChange: (
    updater: (previous: PageSettingsSearch) => PageSettingsSearch
  ) => void
}

export function PageSettingsScreen({
  slug,
  search,
  onSearchChange,
}: PageSettingsProps) {
  const { data: page } = useSuspenseQuery(pageDetailQueryOptions(slug))
  const me = useCurrentUser()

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
        description={`${page.name} · /p/${page.slug}`}
        actions={
          <>
            <PageAction
              icon={ArrowLeftIcon}
              variant="secondary"
              to="/my/u/$handle"
              params={{ handle: me.handle }}
            >
              Back to Profile
            </PageAction>
            <PageAction
              icon={PaletteIcon}
              to="/my/p/$slug/edit"
              params={{ slug: page.slug }}
            >
              Design page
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
