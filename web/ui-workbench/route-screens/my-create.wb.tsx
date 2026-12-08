// Stands in for /my/create (my.nuspace.kz/create).

import { useMemo, useState } from "react"

import {
  CopyIcon,
  ExternalLinkIcon,
  LayoutTemplateIcon,
  PlusIcon,
} from "lucide-react"

import { SearchFilter } from "@/components/shared/list-filters"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { CardGrid } from "@/components/shared/page/card-grid"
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
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { SignedInToggle } from "../components/signed-in"
import {
  COMMUNITY_PAGES,
  CURATED_TEMPLATES,
  CreatePageDialog,
  DEFAULT_TEMPLATE_BANNER,
  ExternalPageCard,
  MY_OWNED_PAGES,
  MyHostShell,
  SHARED_WITH_ME_PAGES,
  type CreateSource,
  type CuratedTemplateRecord,
  type PageRecord,
} from "./my-host.wb.demo"

type CreateTab = "templates" | "existing"

function CuratedTemplateCard({
  template,
  onUse,
}: {
  template: CuratedTemplateRecord
  onUse: (template: CuratedTemplateRecord) => void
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
            <a
              href="?c=my-p-icpc-2026"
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
  page: PageRecord
  onUse: (page: PageRecord) => void
}) {
  return (
    <ExternalPageCard
      page={page}
      interactive={false}
      actions={
        <>
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={
              <a
                href="?c=my-p-icpc-2026"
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
            className="ml-auto"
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

export default function MyCreateScreen() {
  const [signedIn, setSignedIn] = useState(true)
  const [tab, setTab] = useState<CreateTab>("templates")
  const [query, setQuery] = useState("")
  const [dialogSource, setDialogSource] = useState<CreateSource | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogKey, setDialogKey] = useState(0)

  const openCreate = (source: CreateSource) => {
    setDialogSource(source)
    setDialogKey((n) => n + 1)
    setDialogOpen(true)
  }

  const curated = useMemo(
    () => [...CURATED_TEMPLATES].sort((a, b) => a.sortOrder - b.sortOrder),
    []
  )

  const allUsablePages = useMemo(() => {
    const merged = [
      ...MY_OWNED_PAGES,
      ...SHARED_WITH_ME_PAGES,
      ...COMMUNITY_PAGES,
    ].filter((page) => page.hasContent)
    const needle = query.trim().toLowerCase()
    if (!needle) return merged
    return merged.filter((page) =>
      `${page.name} ${page.description ?? ""} ${page.slug}`
        .toLowerCase()
        .includes(needle)
    )
  }, [query])

  return (
    <>
      <MyHostShell
        activeSection="pages"
        signedIn={signedIn}
        gated
        onSignOut={() => setSignedIn(false)}
        onSignIn={() => setSignedIn(true)}
      >
        <Breadcrumb className="mb-3">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="?c=my-pages">Pages</BreadcrumbLink>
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
            <PageAction
              icon={PlusIcon}
              onClick={() => openCreate({ kind: "blank" })}
            >
              Blank Page
            </PageAction>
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
                <span className="ml-1 text-xs text-muted-foreground tabular-nums">
                  {curated.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="existing">
                Copy Existing
                <span className="ml-1 text-xs text-muted-foreground tabular-nums">
                  {
                    [
                      ...MY_OWNED_PAGES,
                      ...SHARED_WITH_ME_PAGES,
                      ...COMMUNITY_PAGES,
                    ].filter((page) => page.hasContent).length
                  }
                </span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="templates" className="pt-4">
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

              {allUsablePages.length === 0 ? (
                <Empty className="border border-dashed">
                  <EmptyHeader>
                    <EmptyTitle>No matching pages</EmptyTitle>
                    <EmptyDescription>
                      Nothing matches &ldquo;{query}&rdquo;.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <CardGrid columns={2}>
                  {allUsablePages.map((page) => (
                    <LayoutCopyCard
                      key={page.id}
                      page={page}
                      onUse={(picked) =>
                        openCreate({ kind: "page", page: picked })
                      }
                    />
                  ))}
                </CardGrid>
              )}
            </TabsContent>
          </Tabs>
        </Page>

        <CreatePageDialog
          key={dialogKey}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          source={dialogSource}
        />
      </MyHostShell>

      <SignedInToggle signedIn={signedIn} onToggle={setSignedIn} />
    </>
  )
}
