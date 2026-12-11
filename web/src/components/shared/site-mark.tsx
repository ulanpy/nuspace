import type { ServiceKey } from "@/lib/hosts"
import { cn } from "@/lib/utils"
import { currentSiteKey, SITE_ICONS } from "./site"

interface SiteMarkProps {
  /** Defaults to the current site. */
  site?: ServiceKey
  /** `md` is the 32px tile beside a page title; `sm` is 20px, for inline use. */
  size?: "sm" | "md"
  className?: string
}

/**
 * The site's sign tile: its icon on its own colour, like the block sign on a
 * campus building. Decorative; the title or link beside it names the site.
 */
export function SiteMark({ site, size = "md", className }: SiteMarkProps) {
  const key = site ?? currentSiteKey()
  const Icon = SITE_ICONS[key]
  return (
    <span
      data-site={site}
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-tile bg-site text-primary-foreground",
        size === "md" ? "size-8" : "size-5",
        className
      )}
    >
      <Icon className={size === "md" ? "size-4.5" : "size-3"} strokeWidth={2} />
    </span>
  )
}
