import { useMemo, useState } from "react"
import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import {
  CopyIcon,
  ExternalLinkIcon,
  LayoutTemplateIcon,
  PlusIcon,
  UploadIcon,
} from "lucide-react"

import { qk } from "@/api/query-keys"
import { SearchFilter } from "@/components/shared/list-filters"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { CardGrid, CardGridSkeleton } from "@/components/shared/page/card-grid"
import {
  CreatePageDialog,
  type CreateSource,
} from "@/components/shared/pages/create-page-dialog"
import { DEFAULT_TEMPLATE_BANNER } from "@/components/shared/pages/default-template-banner"
import { ExternalPageCard } from "@/components/shared/pages/external-page-card"
import { EmptyState } from "@/components/shared/query/boundary"
import { InfiniteList } from "@/components/shared/query/infinite-list"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useDebounced } from "@/hooks/use-debounced"
import { useInfiniteList } from "@/hooks/use-infinite-list"
import { useSession } from "@/hooks/use-session"
import {
  fetchBrowsablePages,
  fetchMyPages,
  mergeUniqueNonEmptyPages,
  pageTemplatesQueryOptions,
  type Page as PageEntity,
  type PageTemplateListItem,
} from "@/lib/pages"

type CreateTab = "templates" | "existing"

function CuratedTemplateCard({
  template,
  onUse,
}: {
  template: PageTemplateListItem
  onUse: (template: PageTemplateListItem) => void
}) {
  return (
    <Card className="h-full gap-0 p-0 transition-shadow duration-(--duration-fast) hover:shadow-md">
      <div className="aspect-3/1 border-b border-border/60 bg-muted">
        <ResilientImage
          src={template.thumbnail ?? DEFAULT_TEMPLATE_BANNER}
          alt={`${template.name} template preview`}
          containerClassName="size-full"
          fallback={
            <div className="flex size-full items-center justify-center bg-muted/60 text-muted-foreground">
              <LayoutTemplateIcon className="size-5" aria-hidden />
            </div>
          }
        />
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3.5">
        <h3 className="font-semibold">{template.name}</h3>
        {template.description ? (
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {template.description}
          </p>
        ) : null}
      </div>

      <div className="flex items-center gap-2 border-t px-3.5 py-2.5">
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={
            <Link
              to="/my/t/$slug"
              params={{ slug: template.slug }}
              target="_blank"
              rel="noreferrer"
            />
          }
        >
          <ExternalLinkIcon aria-hidden />
          Preview
        </Button>
        <Button
          size="sm"
          className="ml-auto"
          onClick={() => onUse(template)}
        >
          Use
        </Button>
      </div>
    </Card>
  )
}

function LayoutCopyCard({
  page,
  onUse,
}: {
  page: PageEntity
  onUse: (page: PageEntity) => void
}) {
  return (
    <ExternalPageCard
      page={page}
      interactive={false}
      showEngagement={false}
      showOwner
      actions={
        <>
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={
              <Link
                to="/my/p/$slug"
                params={{ slug: page.slug }}
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            <ExternalLinkIcon aria-hidden />
            Preview
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onUse(page)}
          >
            <CopyIcon aria-hidden />
            Use layout
          </Button>
        </>
      }
    />
  )
}

export function CreatePageScreen() {
  const session = useSession()
  const [tab, setTab] = useState<CreateTab>("templates")
  const [query, setQuery] = useState("")
  const debouncedQuery = useDebounced(query)
  const [dialogSource, setDialogSource] = useState<CreateSource | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const openCreate = (source: CreateSource) => {
    setDialogSource(source)
    setDialogOpen(true)
  }

  const templatesQuery = useQuery(pageTemplatesQueryOptions())
  const curated = useMemo(
    () =>
      [...(templatesQuery.data?.items ?? [])].sort(
        (a, b) => a.sort_order - b.sort_order
      ),
    [templatesQuery.data?.items]
  )

  const copyFilters = useMemo(
    () => ({ keyword: debouncedQuery || undefined, hasContent: true as const }),
    [debouncedQuery]
  )

  const mineList = useInfiniteList({
    queryKey: qk.pages.mine(copyFilters),
    fetchPage: (page) => fetchMyPages(copyFilters, page),
  })

  const browsableList = useInfiniteList({
    queryKey: qk.pages.list(copyFilters),
    fetchPage: (page) => fetchBrowsablePages(copyFilters, page),
  })

  const usablePages = useMemo(
    () => mergeUniqueNonEmptyPages(mineList.items, browsableList.items),
    [mineList.items, browsableList.items]
  )

  const existingPending =
    (mineList.isPending || browsableList.isPending) && usablePages.length === 0
  const existingError =
    (mineList.isError || browsableList.isError) && usablePages.length === 0

  return (
    <>
      <Breadcrumb className="mb-3">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/my/pages" />}>
              Pages
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Create a Page</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <Page
        title="Create a Page"
        actions={
          <>
            <PageAction
              icon={UploadIcon}
              variant="secondary"
              onClick={() => openCreate({ kind: "markdown" })}
            >
              Import Markdown
            </PageAction>
            <PageAction
              icon={PlusIcon}
              onClick={() => openCreate({ kind: "blank" })}
            >
              Blank Page
            </PageAction>
          </>
        }
      >
        <Tabs
          value={tab}
          onValueChange={(next) => {
            if (next === "templates" || next === "existing") {
              setTab(next)
            }
          }}
        >
          <TabsList variant="line">
            <TabsTrigger value="templates">
              Templates
              {templatesQuery.data ? (
                <span className="ml-1 text-xs text-muted-foreground tabular-nums">
                  {curated.length}
                </span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="existing">
              Copy Existing
              {!existingPending ? (
                <span className="ml-1 text-xs text-muted-foreground tabular-nums">
                  {usablePages.length}
                </span>
              ) : null}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="templates" className="pt-4">
            {templatesQuery.isPending ? (
              <CardGridSkeleton columns={2} />
            ) : templatesQuery.isError ? (
              <EmptyState
                title="Could not load templates"
                description="Try again or start with a blank Page."
              />
            ) : curated.length === 0 ? (
              <EmptyState
                title="No templates available"
                description="Start with a blank Page or copy an existing layout."
              />
            ) : (
              <CardGrid columns={2}>
                {curated.map((template) => (
                  <CuratedTemplateCard
                    key={template.id}
                    template={template}
                    onUse={(picked) =>
                      openCreate({ kind: "template", template: picked })
                    }
                  />
                ))}
              </CardGrid>
            )}
          </TabsContent>

          <TabsContent value="existing" className="space-y-4 pt-4">
            <div className="space-y-2">
              <SearchFilter
                className="w-full max-w-xs sm:w-72 sm:flex-none"
                value={query}
                onChange={setQuery}
                placeholder="Search pages..."
                label="Search existing pages"
              />
              <p className="text-sm text-muted-foreground">
                Copies layout and theme only — text and images start fresh.
              </p>
            </div>

            <InfiniteList
              items={usablePages}
              getKey={(page) => page.id}
              renderItem={(page) => (
                <LayoutCopyCard
                  page={page}
                  onUse={(picked) => openCreate({ kind: "page", page: picked })}
                />
              )}
              isPending={existingPending}
              pending={<CardGridSkeleton columns={1} variant="compact" />}
              isError={existingError}
              error={mineList.error ?? browsableList.error}
              refetch={() => {
                void mineList.refetch()
                void browsableList.refetch()
              }}
              hasNextPage={mineList.hasNextPage || browsableList.hasNextPage}
              isFetchingNextPage={
                mineList.isFetchingNextPage || browsableList.isFetchingNextPage
              }
              fetchNextPage={() => {
                if (mineList.hasNextPage) void mineList.fetchNextPage()
                if (browsableList.hasNextPage) void browsableList.fetchNextPage()
              }}
              empty={
                <EmptyState
                  title="No matching pages"
                  description={
                    query.trim()
                      ? `Nothing matches "${query.trim()}".`
                      : "No existing Pages with content found yet."
                  }
                />
              }
            >
              {(rendered) => <CardGrid columns={1}>{rendered}</CardGrid>}
            </InfiniteList>
          </TabsContent>
        </Tabs>
      </Page>

      <CreatePageDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        source={dialogSource}
        ownerHandle={session?.user.handle}
      />
    </>
  )
}
