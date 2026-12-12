import {
  BookOpenIcon,
  CalendarDaysIcon,
  SearchIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react"

import { siteKeyOf, type ServiceKey } from "@/lib/hosts"

/** Each site's icon: its sign tile, its launcher entry, its cross-site links. */
export const SITE_ICONS: Record<ServiceKey, LucideIcon> = {
  root: SearchIcon,
  courses: BookOpenIcon,
  events: CalendarDaysIcon,
  my: UserIcon,
}

/** The site this page is on. Read once: the host never changes in a page. */
export function currentSiteKey(): ServiceKey {
  return typeof window === "undefined"
    ? "root"
    : siteKeyOf(window.location.hostname)
}
