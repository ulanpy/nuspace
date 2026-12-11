// Stands in for /my/people (my.nuspace.kz/people).

import { useMemo, useState } from "react"

import { SearchFilter } from "@/components/shared/list-filters"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { Page } from "@/components/shared/page"
import { CardGrid } from "@/components/shared/page/card-grid"
import { Card } from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"

import { SignedInToggle } from "../components/signed-in"
import {
  DISCOVER_PEOPLE,
  MyHostShell,
  type ProfileRecord,
} from "./my-host.wb.demo"

function PersonCard({ person }: { person: ProfileRecord }) {
  const initials = person.name
    .split(" ")
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("")

  return (
    <Card className="h-[7.5rem] p-0 transition-shadow duration-(--duration-fast) hover:shadow-md">
      <a
        href="?c=my-u-aigerb"
        className="flex h-full items-start gap-3.5 p-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ResilientImage
          src={person.picture}
          alt={person.name}
          containerClassName="size-12 shrink-0 rounded-full"
          fallback={
            <span
              aria-hidden
              className="grid size-full place-items-center bg-page/15 text-sm font-semibold text-page"
            >
              {initials}
            </span>
          }
        />

        <div className="min-w-0 flex-1 space-y-1">
          <div>
            <h3 className="truncate font-semibold">{person.name}</h3>
            <p className="truncate text-xs text-muted-foreground">
              @{person.handle}
            </p>
          </div>
          {person.bio ? (
            <p className="line-clamp-2 text-sm leading-5 text-muted-foreground">
              {person.bio}
            </p>
          ) : null}
        </div>
      </a>
    </Card>
  )
}

export default function MyPeopleScreen() {
  const [query, setQuery] = useState("")
  const [signedIn, setSignedIn] = useState(true)

  const visiblePeople = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return DISCOVER_PEOPLE.filter((person) => {
      if (person.visibility === "private") return false
      if (!signedIn && person.visibility !== "public") return false
      if (!needle) return true
      return `${person.name} ${person.handle} ${person.bio}`
        .toLowerCase()
        .includes(needle)
    })
  }, [query, signedIn])

  return (
    <>
      <MyHostShell
        activeSection="people"
        signedIn={signedIn}
        onSignOut={() => setSignedIn(false)}
        onSignIn={() => setSignedIn(true)}
      >
        <Page title="People">
          <div className="flex flex-wrap items-center gap-3">
            <SearchFilter
              className="w-full max-w-xs sm:w-72 sm:flex-none"
              value={query}
              onChange={setQuery}
              placeholder="Search people..."
              label="Search people"
            />
          </div>

          {visiblePeople.length === 0 ? (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyTitle>No matching people</EmptyTitle>
                <EmptyDescription>
                  {query
                    ? `No visible Profile matches "${query}".`
                    : "No visible Profiles yet."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <CardGrid columns={2}>
              {visiblePeople.map((person) => (
                <PersonCard key={person.handle} person={person} />
              ))}
            </CardGrid>
          )}
        </Page>
      </MyHostShell>

      <SignedInToggle signedIn={signedIn} onToggle={setSignedIn} />
    </>
  )
}
