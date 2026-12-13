import { useEffect, useState } from "react"
import { Link } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { CheckIcon, ExternalLinkIcon, LinkIcon } from "lucide-react"

import { qk } from "@/api/query-keys"
import { useConnectTelegram } from "@/hooks/use-connect-telegram"
import { type TelegramBindChallenge } from "@/lib/user"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/** How often to re-check whether the bot has completed the binding. */
const POLL_INTERVAL_MS = 2000

/**
 * Watches for the link to complete while the dialog is open.
 *
 * The bot does the binding out-of-band, so nothing tells the page it happened —
 * polling is the only signal. Refetching the session query rather than hitting
 * /me directly means the whole app sees the result at once; the old version
 * fetched /me by hand and then separately asked the user hook to refresh.
 */
function useAwaitTelegramLink(active: boolean) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!active) return undefined

    const id = setInterval(() => {
      void queryClient.refetchQueries({ queryKey: qk.session() })
    }, POLL_INTERVAL_MS)

    return () => {
      clearInterval(id)
    }
  }, [active, queryClient])
}

function ChallengeDialog({
  challenge,
  onClose,
}: {
  challenge: TelegramBindChallenge
  onClose: () => void
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Link Telegram</DialogTitle>
          <DialogDescription>
            Open Telegram and confirm that you want to link your account.
          </DialogDescription>
        </DialogHeader>

        <Button
          nativeButton={false}
          className="w-full"
          render={
            <a href={challenge.link} target="_blank" rel="noopener noreferrer">
              Open Telegram
              <ExternalLinkIcon className="size-4" aria-hidden />
            </a>
          }
        />

        <p className="text-caption text-muted-foreground">
          By linking, you agree to the{" "}
          <Link to="/privacy" className="underline">
            privacy policy
          </Link>
          .
        </p>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Connect-Telegram control for the profile page.
 *
 * Shows linked state, or starts the deeplink challenge. Unlike the old button,
 * it does not hide itself when unlinked state is unknown — the caller decides
 * what to render, and this only handles the action.
 */
export function TelegramLink({
  sub,
  isLinked,
}: {
  sub: string
  isLinked: boolean
}) {
  const [challenge, setChallenge] = useState<TelegramBindChallenge | null>(null)
  const connect = useConnectTelegram()

  // Stop polling the moment the session reports a link, not just on close.
  const waiting = challenge !== null && !isLinked
  useAwaitTelegramLink(waiting)

  if (isLinked && challenge !== null) setChallenge(null)

  if (isLinked) {
    return (
      <Badge variant="success">
        <CheckIcon aria-hidden />
        Connected
      </Badge>
    )
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="outline"
        size="sm"
        disabled={connect.isPending}
        onClick={() => {
          connect.mutate(sub, { onSuccess: setChallenge })
        }}
      >
        <LinkIcon className="size-4" aria-hidden />
        {connect.isPending ? "Preparing…" : "Connect Telegram"}
      </Button>

      {connect.isError && (
        <p className="text-caption text-destructive">
          Couldn't start linking. Try again.
        </p>
      )}

      {challenge && (
        <ChallengeDialog
          challenge={challenge}
          onClose={() => {
            setChallenge(null)
          }}
        />
      )}
    </div>
  )
}
