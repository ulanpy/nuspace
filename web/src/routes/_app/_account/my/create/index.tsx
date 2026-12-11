import { createFileRoute } from "@tanstack/react-router"

import { SignInGate } from "@/components/layouts/account/sign-in-gate"
import { CreatePageScreen } from "@/components/routes/my/create"

/** `my.nuspace.kz/create`: blank Page, curated Templates, or Copy Existing. */
export const Route = createFileRoute("/_app/_account/my/create/")({
  staticData: { shell: { activeSection: "pages" } },
  component: CreateRoute,
})

function CreateRoute() {
  return (
    <SignInGate>
      <CreatePageScreen />
    </SignInGate>
  )
}
