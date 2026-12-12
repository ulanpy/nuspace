import { useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "@tanstack/react-router"
import {
  BookOpenIcon,
  CalendarDaysIcon,
  CalendarIcon,
  FileTextIcon,
  GraduationCapIcon,
  LibraryIcon,
  UserIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react"

import logoUrl from "@/assets/nuspace_logo.svg"
import { Button } from "@/components/ui/button"
import { destinationFor } from "@/lib/hosts"
import { SUGGESTED_TERMS, searchResultsQueryOptions } from "@/lib/search"

import { SearchField } from "./search-field"

type CampusDestinationTo =
  | "/my"
  | "/my/pages"
  | "/my/people"
  | "/events"
  | "/courses"
  | "/courses/stats"
  | "/courses/planner"
  | "/courses/audit"

interface CampusDestination {
  label: string
  to: CampusDestinationTo
  icon: LucideIcon
  siteColor: "var(--site-my)" | "var(--site-events)" | "var(--site-courses)"
}

const CAMPUS_DESTINATIONS: readonly CampusDestination[] = [
  {
    label: "My Nuspace",
    to: "/my",
    icon: UserIcon,
    siteColor: "var(--site-my)",
  },
  {
    label: "Pages",
    to: "/my/pages",
    icon: FileTextIcon,
    siteColor: "var(--site-my)",
  },
  {
    label: "People",
    to: "/my/people",
    icon: UsersIcon,
    siteColor: "var(--site-my)",
  },
  {
    label: "Events",
    to: "/events",
    icon: CalendarIcon,
    siteColor: "var(--site-events)",
  },
  {
    label: "My courses",
    to: "/courses",
    icon: BookOpenIcon,
    siteColor: "var(--site-courses)",
  },
  {
    label: "Course catalog",
    to: "/courses/stats",
    icon: LibraryIcon,
    siteColor: "var(--site-courses)",
  },
  {
    label: "Schedule builder",
    to: "/courses/planner",
    icon: CalendarDaysIcon,
    siteColor: "var(--site-courses)",
  },
  {
    label: "Degree audit",
    to: "/courses/audit",
    icon: GraduationCapIcon,
    siteColor: "var(--site-courses)",
  },
]

const LUCKY_FALLBACKS: readonly CampusDestinationTo[] = [
  "/courses/stats",
  "/my/pages",
  "/events",
  "/my/people",
]

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    const current = copy[index]
    copy[index] = copy[swap]
    copy[swap] = current
  }
  return copy
}

/** The front-door wordmark: Nuspace mark paired with the hero heading. */
function Wordmark() {
  return (
    <h1 className="flex items-center gap-3.5 text-hero text-foreground">
      <img
        src={logoUrl}
        alt=""
        aria-hidden
        className="size-10 shrink-0 sm:size-11"
      />
      <span>Nuspace</span>
    </h1>
  )
}

/**
 * The root host's front door: wordmark, search field, "I'm feeling lucky",
 * suggested queries, and all 8 campus destinations.
 *
 * "I'm feeling lucky" opens the host a typed term names ("pages"), or else
 * searches the typed term and opens its top result. With a blank field it tries
 * the suggested terms in a random order until one hits an indexed result, and
 * falls back to a random featured campus destination so it never dead-ends.
 */
export function FrontDoor() {
  const [value, setValue] = useState("")
  const [lucky, setLucky] = useState(false)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  // Navigating away via `window.location.assign` while `lucky` is true can be
  // frozen into the browser's bfcache; reset on pagehide/pageshow so Back
  // returns an active button.
  useEffect(() => {
    const reset = () => setLucky(false)
    window.addEventListener("pageshow", reset)
    window.addEventListener("pagehide", reset)
    return () => {
      window.removeEventListener("pageshow", reset)
      window.removeEventListener("pagehide", reset)
    }
  }, [])

  async function feelLucky() {
    const typed = value.trim()

    if (typed) {
      const destination = destinationFor(typed, window.location.hostname)
      if (destination) {
        window.location.assign(destination.href)
        return
      }
      setLucky(true)
      try {
        const data = await queryClient.fetchInfiniteQuery(
          searchResultsQueryOptions({ q: typed })
        )
        const top = data.pages[0]?.results[0]
        if (top) {
          window.location.assign(top.url)
          return
        }
      } catch {
        // The results page shows the error state, with the campus hosts.
      }
      setLucky(false)
      void navigate({ to: "/", search: { q: typed } })
      return
    }

    setLucky(true)
    for (const term of shuffled(SUGGESTED_TERMS)) {
      try {
        const data = await queryClient.fetchInfiniteQuery(
          searchResultsQueryOptions({ q: term })
        )
        const top = data.pages[0]?.results[0]
        if (top) {
          window.location.assign(top.url)
          return
        }
      } catch {
        // Try the next suggested term before falling back to a destination.
      }
    }
    setLucky(false)
    const fallback =
      LUCKY_FALLBACKS[Math.floor(Math.random() * LUCKY_FALLBACKS.length)]
    void navigate({ to: fallback })
  }

  return (
    <div className="flex flex-col items-center pt-[10vh] pb-12 sm:pt-[14vh]">
      <Wordmark />

      <SearchField
        size="hero"
        value={value}
        onValueChange={setValue}
        className="mt-7 max-w-xl"
      >
        <div className="mt-4 flex justify-center">
          <Button
            type="button"
            variant="outline"
            disabled={lucky}
            className="h-9 rounded-control border-border bg-card px-4 text-body font-medium text-foreground shadow-none hover:bg-accent dark:border-input dark:bg-card dark:hover:bg-accent"
            onClick={() => {
              void feelLucky()
            }}
          >
            I&apos;m feeling lucky
          </Button>
        </div>
      </SearchField>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <span className="text-meta text-muted-foreground">Try</span>
        <ul
          aria-label="Try searching for"
          className="flex flex-wrap justify-center gap-1.5"
        >
          {SUGGESTED_TERMS.map((term) => (
            <li key={term}>
              <Button
                variant="outline"
                nativeButton={false}
                className="rounded-control border-border bg-card px-3 text-meta font-normal text-foreground shadow-none hover:bg-accent hover:text-foreground dark:border-input dark:bg-card dark:hover:bg-accent"
                render={<Link to="/" search={{ q: term }} />}
              >
                {term}
              </Button>
            </li>
          ))}
        </ul>
      </div>

      <nav
        aria-label="Campus destinations"
        className="mt-10 grid w-full max-w-3xl grid-cols-2 gap-2.5 sm:grid-cols-4"
      >
        {CAMPUS_DESTINATIONS.map((destination) => {
          const Icon = destination.icon
          return (
            <Link
              key={destination.to}
              to={destination.to}
              className="flex min-w-0 items-center gap-2.5 rounded-panel border border-border bg-card px-3 py-2.5 transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span
                aria-hidden
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-tile"
                style={{
                  backgroundColor: `color-mix(in oklch, ${destination.siteColor} 14%, transparent)`,
                  color: destination.siteColor,
                }}
              >
                <Icon className="size-4" />
              </span>
              <span className="truncate text-body font-medium text-foreground">
                {destination.label}
              </span>
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
