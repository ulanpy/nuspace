import { Outlet, useMatches, useSearch } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"

import { visibleSections } from "@/lib/shell"
import { sessionQueryOptions } from "@/lib/user"
import { cn } from "@/lib/utils"
import { Rail } from "./rail"
import { SiteFooter } from "./site-footer"
import { SiteHeader } from "./site-header"
import type { ShellOptions } from "./types"

export type { RailSection, ShellOptions } from "./types"

/**
 * The shell every host renders inside: the shared header, the host's rail when
 * it has sections, the content, and the shared footer.
 *
 * It decides nothing about which routes exist on which host (nginx and the
 * route table do). A route shapes it through `staticData.shell`, read from
 * every match root first, so a layout route's sections cover its subtree and a
 * deeper route can override a key:
 *
 *     export const Route = createFileRoute("/_app/_account")({
 *       staticData: { shell: { sections: ACCOUNT_SECTIONS } },
 *     })
 */
export function SiteLayout() {
  const shell = useMatches({
    select: (matches) =>
      matches.reduce<ShellOptions>(
        (merged, match) => ({ ...merged, ...match.staticData.shell }),
        {}
      ),
  })

  // The session is already in the cache: `_app` resolves it before any screen
  // renders. A row that is about the signed-in person drops out without one.
  const { data: session } = useQuery(sessionQueryOptions)
  const user = session?.user ?? null
  const sections = visibleSections(
    shell.sections,
    Boolean(session),
    user?.role === "admin"
  )
  const searchQuery = useSearch({
    strict: false,
    select: (search) => (typeof search.q === "string" ? search.q.trim() : ""),
  })
  const quiet = Boolean(shell.quietFrontDoor && !searchQuery)

  if (shell.bare) return <Outlet />

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <SiteHeader
        sections={sections}
        user={user}
        activeSection={shell.activeSection}
        search={shell.search}
        brand={shell.brand}
        brandTo={shell.brandTo}
        centered={shell.centered}
        footerInRail={shell.footerInRail}
        collapseRail={shell.collapseRail}
        quiet={quiet}
      />
      <div
        className={
          shell.centered
            ? "mx-auto flex min-h-0 w-full max-w-5xl flex-1 gap-6 px-4 sm:px-6 md:gap-8"
            : "flex flex-1"
        }
      >
        {sections && !shell.collapseRail ? (
          <Rail
            sections={sections}
            user={user}
            activeSection={shell.activeSection}
            centered={shell.centered}
            footerInRail={shell.footerInRail}
          />
        ) : null}
        {/* The gutter lives here and nowhere else: screens never set their own
            padding, so they cannot end up padded twice. */}
        <main
          className={cn(
            shell.centered
              ? "min-w-0 flex-1 py-6"
              : "min-w-0 flex-1 px-3 py-4 sm:px-4 sm:py-6 lg:px-6",
            shell.compactTop && "pt-1 sm:pt-2"
          )}
        >
          <Outlet />
        </main>
      </div>
      {shell.footerInRail && !shell.collapseRail ? null : (
        <SiteFooter quiet={quiet} />
      )}
    </div>
  )
}
