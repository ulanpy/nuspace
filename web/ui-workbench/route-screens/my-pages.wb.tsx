// Stands in for /my/pages (my.nuspace.kz/pages).

import { useMemo, useState } from "react"

import { PlusIcon } from "lucide-react"

import { SearchFilter } from "@/components/shared/list-filters"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { CardGrid } from "@/components/shared/page/card-grid"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"

import { SignedInToggle } from "../components/signed-in"
import {
  COMMUNITY_PAGES,
  ExternalPageCard,
  MY_OWNED_PAGES,
  MyHostShell,
} from "./my-host.wb.demo"

export default function MyPagesScreen() {
  const [query, setQuery] = useState("")
  const [signedIn, setSignedIn] = useState(true)

  const visiblePages = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const allPages = [...MY_OWNED_PAGES, ...COMMUNITY_PAGES].filter(
      (page) => page.hasContent
    )
    return allPages.filter((page) => {
      if (page.visibility === "private") return false
      if (!signedIn && page.visibility !== "public") return false
      if (!needle) return true
      return `${page.name} ${page.slug} ${page.description ?? ""}`
        .toLowerCase()
        .includes(needle)
    })
  }, [query, signedIn])

  return (
    <>
      <MyHostShell
        activeSection="pages"
        signedIn={signedIn}
        onSignOut={() => setSignedIn(false)}
        onSignIn={() => setSignedIn(true)}
      >
        <Page
          title="Pages"
          actions={
            signedIn ? (
              <PageAction icon={PlusIcon} href="?c=my-create">
                Create Page
              </PageAction>
            ) : undefined
          }
        >
          <div className="flex flex-wrap items-center gap-3">
            <SearchFilter
              className="w-full max-w-xs sm:w-72 sm:flex-none"
              value={query}
              onChange={setQuery}
              placeholder="Search pages..."
              label="Search pages"
            />
          </div>

          {visiblePages.length === 0 ? (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyTitle>No matching Pages</EmptyTitle>
                <EmptyDescription>
                  {query
                    ? `No visible Page matches "${query}".`
                    : "No visible Pages yet."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <CardGrid columns={2}>
              {visiblePages.map((page) => (
                <ExternalPageCard key={page.id} page={page} />
              ))}
            </CardGrid>
          )}
        </Page>
      </MyHostShell>

      <SignedInToggle signedIn={signedIn} onToggle={setSignedIn} />
    </>
  )
}
