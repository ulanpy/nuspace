import { useEffect, useMemo, useState } from "react"
import { Link } from "@tanstack/react-router"

import type { PeopleSearch } from "@/routes/_app/_account/my/people"
import { qk } from "@/api/query-keys"
import { SearchFilter, SortSelect } from "@/components/shared/list-filters"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { Page } from "@/components/shared/page"
import { CardGrid, CardGridSkeleton } from "@/components/shared/page/card-grid"
import { EmptyState } from "@/components/shared/query/boundary"
import { InfiniteList } from "@/components/shared/query/infinite-list"
import { Card } from "@/components/ui/card"
import { useDebounced } from "@/hooks/use-debounced"
import { useInfiniteList } from "@/hooks/use-infinite-list"
import { useSession } from "@/hooks/use-session"
import {
  DEFAULT_PEOPLE_SORT,
  PEOPLE_SORT_OPTIONS,
  fetchProfiles,
  type ProfileListItem,
} from "@/lib/profiles"
import { ProfilePublicationPrompt } from "./profile-publication-prompt"

interface PeopleProps {
  search: PeopleSearch
  onSearchChange: (
    updater: (previous: PeopleSearch) => PeopleSearch,
    replace?: boolean
  ) => void
}

function PersonCard({ person }: { person: ProfileListItem }) {
  const fullName = `${person.name} ${person.surname}`.trim()
  const initials =
    `${person.name.charAt(0)}${person.surname.charAt(0)}`.toUpperCase() ||
    person.handle.charAt(0).toUpperCase()

  return (
    <Card className="h-28 gap-0 p-0 transition-shadow duration-(--duration-fast) hover:shadow-md">
      <Link
        to="/my/u/$handle"
        params={{ handle: person.handle }}
        className="flex h-full items-center gap-3.5 rounded-xl px-4 py-3.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ResilientImage
          src={person.picture}
          alt={fullName}
          containerClassName="size-12 shrink-0 rounded-full"
          fallback={
            <span
              aria-hidden
              className="grid size-full place-items-center bg-page/15 text-body font-semibold text-page"
            >
              {initials}
            </span>
          }
        />

        <div className="min-w-0 flex-1">
          <div className="space-y-0.5">
            <h2 className="truncate text-body font-semibold">{fullName}</h2>
            <p className="truncate text-caption text-muted-foreground">
              @{person.handle}
            </p>
          </div>
          {person.bio ? (
            <p className="mt-1.5 line-clamp-2 text-body text-muted-foreground">
              {person.bio}
            </p>
          ) : null}
        </div>
      </Link>
    </Card>
  )
}

/**
 * The People directory (`my.nuspace.kz/people`).
 */
export function PeopleDirectoryScreen({ search, onSearchChange }: PeopleProps) {
  const userSub = useSession()?.user.sub
  const { q } = search
  const sort = search.sort ?? DEFAULT_PEOPLE_SORT
  const [searchInput, setSearchInput] = useState(q ?? "")
  const debouncedSearch = useDebounced(searchInput)
  const filters = useMemo(
    () => ({ keyword: q, sort: sort === "newest" ? sort : undefined }),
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
    queryKey: qk.profiles.list(filters),
    fetchPage: (page) => fetchProfiles(filters, page),
    getId: (person) => person.handle,
  })

  return (
    <Page title="People">
      <div className="flex flex-wrap items-center gap-3">
        <SearchFilter
          className="w-full max-w-xs sm:w-72 sm:flex-none"
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search people"
          label="Search people"
        />
        <SortSelect
          value={sort}
          options={PEOPLE_SORT_OPTIONS}
          onChange={(next) => {
            onSearchChange((previous) => ({
              ...previous,
              sort: next === DEFAULT_PEOPLE_SORT ? undefined : next,
            }))
          }}
        />
      </div>

      <InfiniteList
        items={list.items}
        getKey={(person) => person.handle}
        renderItem={(person) => <PersonCard person={person} />}
        isPending={list.isPending}
        pending={<CardGridSkeleton columns={2} />}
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
            title="No matching people"
            description={
              q
                ? `No visible Profile matches "${q}".`
                : "No visible Profiles yet."
            }
          />
        }
      >
        {(rendered) => <CardGrid columns={2}>{rendered}</CardGrid>}
      </InfiniteList>
      {userSub && !list.isPending && !list.isError ? (
        <ProfilePublicationPrompt key={userSub} userSub={userSub} />
      ) : null}
    </Page>
  )
}
