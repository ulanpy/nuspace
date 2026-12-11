import { useSuspenseQuery } from "@tanstack/react-query"
import { PaletteIcon } from "lucide-react"

import type { PageSettingsSearch } from "@/routes/_app/_account/my/p/$slug/settings"
import { AdminControls } from "@/components/routes/my/p/$slug/settings/admin-controls"
import { GeneralSettings } from "@/components/routes/my/p/$slug/settings/general"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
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

  return (
    <Page
      title="Page settings"
      description={`${page.name} · /p/${page.slug}`}
      back={{
        label: "Back to page",
        to: "/my/p/$slug",
        params: { slug: page.slug },
      }}
      width="prose"
      actions={
        <PageAction
          icon={PaletteIcon}
          to="/my/p/$slug/edit"
          params={{ slug: page.slug }}
        >
          Design page
        </PageAction>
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
  )
}
