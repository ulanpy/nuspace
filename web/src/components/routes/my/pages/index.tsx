import { useEffect, useMemo, useState } from "react"
import { PlusIcon } from "lucide-react"

import type { PagesSearch } from "@/routes/_app/_account/my/pages"
import { qk } from "@/api/query-keys"
import { SearchFilter, SortSelect } from "@/components/shared/list-filters"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { CardGrid, CardGridSkeleton } from "@/components/shared/page/card-grid"
import { ExternalPageCard } from "@/components/shared/pages/external-page-card"
import { EmptyState } from "@/components/shared/query/boundary"
import { InfiniteList } from "@/components/shared/query/infinite-list"
import { useDebounced } from "@/hooks/use-debounced"
import { useInfiniteList } from "@/hooks/use-infinite-list"
import { useSession } from "@/hooks/use-session"
import {
  BEST_MATCH_SORT_OPTIONS,
  DEFAULT_DIRECTORY_SORT,
  DIRECTORY_SORT_OPTIONS,
  fetchBrowsablePages,
  pageListSortParams,
} from "@/lib/pages"

interface PagesProps {
  search: PagesSearch
  onSearchChange: (
    updater: (previous: PagesSearch) => PagesSearch,
    replace?: boolean
  ) => void
}

/**
 * The browsable Pages directory (`my.nuspace.kz/pages`).
 */
export function PagesDirectoryScreen({ search, onSearchChange }: PagesProps) {
  const session = useSession()
  const { q } = search
  const sort = search.sort ?? DEFAULT_DIRECTORY_SORT
  const [searchInput, setSearchInput] = useState(q ?? "")
  const debouncedSearch = useDebounced(searchInput)
  // A keyword ranks by relevance server-side, so the chosen order is neither
  // sent nor part of the key while one is set.
  const filters = useMemo(
    () => ({ keyword: q, ...(q ? {} : pageListSortParams(sort)) }),
    [q, sort]
  )

  const [previousQuery, setPreviousQuery] = useState(q)
  if (previousQuery !== q) {
    setPreviousQuery(q)
    setSearchInput(q ?? "")
  }

  useEffect(() => {
    onSearchChange(
      (previous) => ({ ...previous, q: debouncedSearch || undefined }),
      true
    )
  }, [debouncedSearch, onSearchChange])

  const list = useInfiniteList({
    queryKey: qk.pages.list(filters),
    fetchPage: (page) => fetchBrowsablePages(filters, page),
  })

  return (
    <Page
      title="Pages"
      actions={
        session ? (
          <PageAction icon={PlusIcon} to="/my/create">
            Create Page
          </PageAction>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <SearchFilter
          className="w-full max-w-xs sm:w-72 sm:flex-none"
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search pages..."
          label="Search pages"
        />
        {q ? (
          <SortSelect
            value="relevance"
            options={BEST_MATCH_SORT_OPTIONS}
            onChange={() => undefined}
            disabled
          />
        ) : (
          <SortSelect
            value={sort}
            options={DIRECTORY_SORT_OPTIONS}
            onChange={(next) => {
              onSearchChange((previous) => ({
                ...previous,
                sort: next === DEFAULT_DIRECTORY_SORT ? undefined : next,
              }))
            }}
          />
        )}
      </div>

      <InfiniteList
        items={list.items}
        getKey={(page) => page.id}
        renderItem={(page) => <ExternalPageCard page={page} showOwner />}
        isPending={list.isPending}
        pending={<CardGridSkeleton columns={1} variant="compact" />}
        isError={list.isError}
        error={list.error}
        refetch={() => {
          void list.refetch()
        }}
        hasNextPage={list.hasNextPage}
        isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={() => {
          void list.fetchNextPage()
        }}
        empty={
          <EmptyState
            title="No matching Pages"
            description={
              q
                ? `No visible Page matches "${q}".`
                : "No visible Pages yet."
            }
          />
        }
      >
        {(rendered) => <CardGrid columns={1}>{rendered}</CardGrid>}
      </InfiniteList>
    </Page>
  )
}
