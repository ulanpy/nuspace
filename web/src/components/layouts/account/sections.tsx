import { linkOptions } from "@tanstack/react-router"
import { FileTextIcon, UserIcon, UsersIcon } from "lucide-react"

import type { RailSection } from "@/components/layouts/site"

/**
 * The `my` host's rail: `Profile` (signed-in Members), `People`, `Pages`.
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
]
