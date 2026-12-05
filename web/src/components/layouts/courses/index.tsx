import { useEffect, useRef, type ReactNode } from "react"
import { Link } from "@tanstack/react-router"

import { Page } from "@/components/shared/page"
import { COURSES_SECTIONS } from "./sections"

export function CoursesPage({ children }: { children: ReactNode }) {
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = navRef.current
    const active = nav?.querySelector("a[data-status=active]")
    if (!nav || !active) return

    const strip = nav.getBoundingClientRect()
    const tab = active.getBoundingClientRect()
    if (tab.right > strip.right) nav.scrollLeft += tab.right - strip.right
    if (tab.left < strip.left) nav.scrollLeft -= strip.left - tab.left
  }, [])

  return (
    <Page
      title="Courses"
      description="Manage your classes, assignments, GPA and semester planning."
    >
      <div className="space-y-4">
        <nav ref={navRef} aria-label="Courses" className="overflow-x-auto">
          <div className="flex min-w-max items-center gap-1 border-b border-border">
            {COURSES_SECTIONS.map(({ to, label, icon: Icon, exact }) => (
              <Link
                key={to}
                to={to}
                preload={to === "/courses/stats" ? "render" : undefined}
                activeOptions={{ exact, includeSearch: false }}
                className="inline-flex min-h-11 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[status=active]:border-primary data-[status=active]:text-foreground"
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {label}
              </Link>
            ))}
          </div>
        </nav>

        {children}
      </div>
    </Page>
  )
}
