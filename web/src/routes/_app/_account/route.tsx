import { createFileRoute } from "@tanstack/react-router"

import { ACCOUNT_SECTIONS } from "@/components/layouts/account/sections"

/**
 * The `my` host's centered shell (`My Nuspace`, bordered-less rail with footer links).
 */
export const Route = createFileRoute("/_app/_account")({
  staticData: {
    shell: {
      sections: ACCOUNT_SECTIONS,
      brand: "My Nuspace",
      brandTo: "/my",
      centered: true,
      footerInRail: true,
    },
  },
})
