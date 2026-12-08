import { createFileRoute } from "@tanstack/react-router"

import { SignInGate } from "@/components/layouts/account/sign-in-gate"
import { ProfileSettingsScreen } from "@/components/routes/my/settings"

/** `my.nuspace.kz/settings`: handle, visibility, and notifications. */
export const Route = createFileRoute("/_app/_account/my/settings/")({
  staticData: { shell: { activeSection: "profile" } },
  component: SettingsRoute,
})

function SettingsRoute() {
  return (
    <SignInGate>
      <ProfileSettingsScreen />
    </SignInGate>
  )
}
