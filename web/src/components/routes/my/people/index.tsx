import { useEffect, useMemo, useState } from "react"
import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { LockIcon } from "lucide-react"

import type { PeopleSearch } from "@/routes/_app/_account/my/people"
import { qk } from "@/api/query-keys"
import { useSignInHref } from "@/components/layouts/site/use-sign-in-href"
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
  myProfileQueryOptions,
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
    <Card className="h-28 gap-0 rounded-panel p-0 transition-colors hover:bg-accent/40">
      <Link
        to="/my/u/$handle"
        params={{ handle: person.handle }}
        className="flex h-full items-center gap-4 rounded-panel px-4 py-3.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ResilientImage
          src={person.picture}
          alt={fullName}
          containerClassName="size-18 shrink-0 rounded-full"
          fallback={
            <span
              aria-hidden
              className="grid size-full place-items-center bg-page/15 text-headline font-semibold text-page"
            >
              {initials}
            </span>
          }
        />

        <div className="min-w-0 flex-1">
          <div className="space-y-0.5">
            <h2 className="h-5 truncate text-body font-semibold">{fullName}</h2>
            <p className="h-4 truncate text-caption text-muted-foreground">
              @{person.handle}
            </p>
          </div>
          <p className="mt-1.5 line-clamp-2 h-10 text-body text-muted-foreground">
            {person.bio ?? ""}
          </p>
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
  const signInHref = useSignInHref()
  const { data: profile } = useQuery({
    ...myProfileQueryOptions(),
    enabled: Boolean(userSub),
  })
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
    <Page
      title="People"
      description={
        <div className="space-y-2">
          <p>
            {userSub ? (
              "Explore profiles shared by members of the NU community."
            ) : (
              <>
                Explore public profiles from the NU community.{" "}
                <a className="text-primary underline" href={signInHref}>
                  Sign in
                </a>{" "}
                to see profiles shared with members.
              </>
            )}
          </p>
          {userSub &&
            profile?.visibility === "private" &&
            !profile.publication_decision_pending && (
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <LockIcon aria-hidden className="size-4 shrink-0" />
                <span>
                  Your profile is private.{" "}
                  <Link className="text-primary underline" to="/my/settings">
                    Manage visibility
                  </Link>
                </span>
              </p>
            )}
        </div>
      }
    >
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
      {userSub ? (
        <ProfilePublicationPrompt key={userSub} userSub={userSub} />
      ) : null}
    </Page>
  )
}
