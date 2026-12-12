import { linkOptions } from "@tanstack/react-router"
import {
  ArrowUpRightIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  FileTextIcon,
  UserIcon,
  UsersIcon,
} from "lucide-react"

import type { RailSection } from "@/components/layouts/site"

// oxlint-disable-next-line react/only-export-components
function CupidIcon({
  className,
  "aria-hidden": ariaHidden,
}: {
  className?: string
  "aria-hidden"?: boolean
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden={ariaHidden}
    >
      <path d="M16.5 14c1.2-1.15 2.5-2.55 2.5-4.35a4 4 0 0 0-7.2-2.4A4 4 0 0 0 4.6 9.65c0 1.8 1.3 3.2 2.5 4.35l4.7 4.5Z" />
      <path d="M3 21 8.6 15.4" />
      <path d="M2 19h3v3" />
      <path d="M17.8 6.2 21 3" />
      <path d="M17 3h4v4" />
    </svg>
  )
}

/**
 * The `my` host's rail: `Profile` (signed-in Members), `People`, `Pages`,
 * plus cross-site shortcuts below a divider (`Courses`, `Events`, `Cupid`).
 */
export const ACCOUNT_SECTIONS: readonly RailSection[] = [
  {
    id: "profile",
    linkProps: (user) =>
      linkOptions({
        to: "/my/u/$handle",
        params: { handle: user?.handle ?? "" },
      }),
    exact: true,
    label: "Profile",
    icon: UserIcon,
    requiresSession: true,
  },
  {
    id: "people",
    to: "/my/people",
    label: "People",
    icon: UsersIcon,
  },
  {
    id: "pages",
    to: "/my/pages",
    label: "Pages",
    icon: FileTextIcon,
  },
  {
    id: "courses",
    to: "/courses",
    label: "Courses",
    icon: BookOpenIcon,
    trailing: ArrowUpRightIcon,
    dividerBefore: true,
    newTab: true,
  },
  {
    id: "events",
    to: "/events",
    label: "Events",
    icon: CalendarDaysIcon,
    trailing: ArrowUpRightIcon,
    newTab: true,
  },
  {
    id: "cupid",
    label: "Cupid",
    icon: CupidIcon,
    disabled: true,
    badgeText: "Soon",
  },
]
