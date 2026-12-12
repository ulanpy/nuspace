import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { ProfilePublicationDialog } from "@/components/shared/profile-publication-dialog"
import { myProfileQueryOptions } from "@/lib/profiles"

export function ProfilePublicationPrompt({ userSub }: { userSub: string }) {
  const key = `nuspace:profile-publication-dismissed:${userSub}`
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem(key) === "1"
  )
  const { data: settings } = useQuery({
    ...myProfileQueryOptions(),
    enabled: !dismissed,
  })

  if (dismissed || !settings?.publication_decision_pending) return null

  return (
    <ProfilePublicationDialog
      settings={settings}
      audience="internal"
      offerPrivate
      onClose={() => {
        sessionStorage.setItem(key, "1")
        setDismissed(true)
      }}
    />
  )
}
