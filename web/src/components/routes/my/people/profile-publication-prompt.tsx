import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { ProfilePublicationDialog } from "@/components/shared/profile-publication-dialog"
import { myProfileQueryOptions } from "@/lib/profiles"

const PROMPT_DELAY_MS = 5_000

export function ProfilePublicationPrompt({ userSub }: { userSub: string }) {
  const key = `nuspace:profile-publication-dismissed:${userSub}`
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem(key) === "1"
  )
  const { data: settings } = useQuery({
    ...myProfileQueryOptions(),
    enabled: !dismissed,
  })

  const [ready, setReady] = useState(false)
  const shouldPrompt =
    !dismissed && settings?.publication_decision_pending === true

  useEffect(() => {
    if (!shouldPrompt || ready) return undefined

    let timer: number | undefined
    const waitWhileVisible = () => {
      window.clearTimeout(timer)
      if (document.visibilityState === "visible") {
        timer = window.setTimeout(() => setReady(true), PROMPT_DELAY_MS)
      }
    }

    waitWhileVisible()
    document.addEventListener("visibilitychange", waitWhileVisible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", waitWhileVisible)
    }
  }, [ready, shouldPrompt])

  if (!shouldPrompt || !ready || !settings) return null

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
