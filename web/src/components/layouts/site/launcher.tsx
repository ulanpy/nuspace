import { Link } from "@tanstack/react-router"
import { LayoutGridIcon } from "lucide-react"
import type { LinkProps } from "@tanstack/react-router"

import { SiteMark } from "@/components/shared/site-mark"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { ServiceKey } from "@/lib/hosts"
import { launcherItems } from "@/lib/shell"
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

/**
 * The launcher: a grid of the four hosts, the one place every host is listed
 * at once, each in its own colour, with the current one marked.
 */
export function Launcher() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-10 sm:size-8"
            aria-label="Nuspace sites"
          >
            <LayoutGridIcon className="size-5" aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-72 p-2">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Nuspace sites</DropdownMenuLabel>
          <div className="grid grid-cols-2 gap-1">
            {ITEMS.map(({ key, name, current }) => {
              return (
                <DropdownMenuItem
                  key={key}
                  render={<Link to={FRONT_DOORS[key]} />}
                  aria-current={current ? "true" : undefined}
                  className={cn(
                    "flex items-center gap-2 p-2 text-body",
                    current &&
                      "bg-selected font-semibold text-selected-foreground"
                  )}
                >
                  <SiteMark site={key} size="sm" />
                  <span className="whitespace-nowrap">{name}</span>
                </DropdownMenuItem>
              )
            })}
          </div>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
