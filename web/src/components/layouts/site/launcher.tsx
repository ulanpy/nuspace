import { Link } from "@tanstack/react-router"
import { ArrowUpRightIcon, LayoutGridIcon } from "lucide-react"
import type { LinkProps } from "@tanstack/react-router"

import { SiteMark } from "@/components/shared/site-mark"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { ServiceKey } from "@/lib/hosts"
import { launcherItems } from "@/lib/shell"
import { STUDENT_TOOLS } from "@/lib/student-tools"
import { cn } from "@/lib/utils"

/**
 * Where each tile goes, as a router path. The router's host rewrite turns it
 * into the host that serves it, in the visitor's environment.
 */
const FRONT_DOORS: Record<ServiceKey, LinkProps["to"]> = {
  root: "/",
  courses: "/courses",
  events: "/events",
  my: "/my",
}

/** Read once: the hostname only decides which tile is lit. */
const ITEMS = launcherItems(window.location.hostname)

const TILE_CLASS =
  "gap-2 p-2 text-body whitespace-nowrap max-[350px]:gap-1.5 max-[350px]:px-1"

export function Launcher() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-10 sm:size-8"
            aria-label="Nuspace sites and student tools"
          >
            <LayoutGridIcon className="size-5" aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent
        align="end"
        className="w-88 max-w-[calc(100vw-1rem)] p-2"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>Nuspace sites</DropdownMenuLabel>
          <div className="grid grid-cols-[1.2fr_1fr] gap-1">
            {ITEMS.map(({ key, name, current }) => {
              return (
                <DropdownMenuItem
                  key={key}
                  render={<Link to={FRONT_DOORS[key]} />}
                  aria-current={current ? "true" : undefined}
                  className={cn(
                    TILE_CLASS,
                    current &&
                      "bg-selected font-semibold text-selected-foreground"
                  )}
                >
                  <SiteMark site={key} size="sm" />
                  {name}
                </DropdownMenuItem>
              )
            })}
          </div>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Student tools</DropdownMenuLabel>
          <div className="grid grid-cols-[1.2fr_1fr] gap-1">
            {STUDENT_TOOLS.map(({ name, href, logo, description }) => (
              <DropdownMenuItem
                key={href}
                render={
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${name} (opens in a new tab)`}
                  />
                }
                title={description}
                className={TILE_CLASS}
              >
                <img
                  src={logo}
                  alt=""
                  className="size-5 shrink-0 rounded-tile"
                />
                <span className="flex flex-1 items-center justify-between gap-1">
                  {name}
                  <ArrowUpRightIcon
                    aria-hidden
                    className="size-3.5 text-muted-foreground"
                  />
                </span>
              </DropdownMenuItem>
            ))}
          </div>
          <DropdownMenuItem
            render={<Link to="/tools" />}
            className="mt-1 justify-center text-primary"
          >
            View all tools
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
