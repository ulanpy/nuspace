import type { ComponentType } from "react"
import type { LinkProps } from "@tanstack/react-router"
import type { LucideIcon } from "lucide-react"

import type { CurrentUser } from "@/lib/user"

export type RailIcon = ComponentType<{
  className?: string
  "aria-hidden"?: boolean
}>

interface RailSectionBase {
  /** Stable identifier matched against `ShellOptions.activeSection`. */
  id?: string
  label: string
  icon: RailIcon
  /** Lit only on `to` itself, not below it: a host's front door. */
  exact?: boolean
  /** Sits hard right, for a row that leaves the host. */
  trailing?: LucideIcon
  /**
   * Sits hard right too, for a row that carries a number. A component so it
   * can fetch its own count; it renders nothing when it has none.
   */
  badge?: ComponentType
  /** Static text label sitting hard right (e.g. `"Soon"`). */
  badgeText?: string
  /** Renders a hairline separator above this row. */
  dividerBefore?: boolean
  /** Open the destination in a new browser tab (`target="_blank"`). */
  newTab?: boolean
  /** Hidden from a signed-out visitor: the row is about the signed-in person. */
  requiresSession?: boolean
  /** Hidden from everyone except an admin: the row is an admin tool. */
  adminOnly?: boolean
}

/**
 * One row of a host's rail. It goes to a route (`to`), or, until the route
 * exists, to an address on the host (`href`); a ticket that adds the route
 * swaps the `href` for a `to` and the build then guards it.
 */
export type RailSection = RailSectionBase &
  (
    | {
        /**
         * Typed against the route tree, so a section whose route moves fails
         * the build here rather than linking to a 404.
         */
        to: LinkProps["to"]
        linkProps?: never
        href?: never
        disabled?: boolean
      }
    | {
        /** Dynamic route target resolved from the signed-in user (e.g. `/my/u/$handle`). */
        linkProps: (user: CurrentUser | null) => LinkProps
        to?: never
        href?: never
        disabled?: boolean
      }
    | { href: string; to?: never; linkProps?: never; disabled?: boolean }
    | { disabled: true; to?: never; linkProps?: never; href?: never }
  )

/**
 * What a route tells the site shell. Set it as `staticData.shell` on a layout
 * route and every screen below it inherits it; a deeper route that sets a key
 * overrides it for its own subtree.
 */
export interface ShellOptions {
  /**
   * The host's sections: a sticky rail beside the content from `md` up, and a
   * sheet from the header's burger below it. No sections, no rail, no burger.
   */
  sections?: readonly RailSection[]
  /** Override the highlighted rail section id (e.g. `profile` on `/settings`). */
  activeSection?: string | null
  /** Brand wordmark next to the mark; defaults to `"Nuspace"`. */
  brand?: string
  /** Where clicking the header brand navigates; defaults to `"/"`. */
  brandTo?: LinkProps["to"]
  /** Center header and rail+main within `max-w-5xl` (used by `My Nuspace`). */
  centered?: boolean
  /** Reduce the gap below the header for routes that start with tabs. */
  compactTop?: boolean
  /** Move About/Privacy/Terms links into the bottom of the rail instead of SiteFooter. */
  footerInRail?: boolean
  /** Keep sections in the header menu sheet at all widths so wide screens get full width. */
  collapseRail?: boolean
  /**
   * A field in the header, for the search screens. It is a component so it
   * can read its own route's search params.
   */
  search?: ComponentType
  /**
   * When there is no active search query (`?q=`), strip the header brand,
   * surface fill, and hairline borders from both header and footer so the
   * front door sits directly on the page ground.
   */
  quietFrontDoor?: boolean
  /**
   * No header, rail, footer or gutter: a screen that brings its own compact
   * bar and wants the whole viewport, like a Page and its editor.
   */
  bare?: boolean
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    shell?: ShellOptions
  }
}
