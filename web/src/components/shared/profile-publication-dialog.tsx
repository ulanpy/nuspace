import { useId, useState } from "react"
import { Link } from "@tanstack/react-router"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import { PROFILE_PUBLICATION_V1 } from "@/components/shared/legal/profile-publication-v1"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  handleSchema,
  useUpdateProfileSettings,
  type ProfileSettings,
} from "@/lib/profiles"

export function ProfilePublicationDialog({
  settings,
  audience,
  offerPrivate = false,
  onClose,
}: {
  settings: ProfileSettings
  audience: "internal" | "public"
  offerPrivate?: boolean
  onClose: () => void
}) {
  const update = useUpdateProfileSettings()
  const handleId = useId()
  const [handle, setHandle] = useState(settings.handle)
  const parsed = handleSchema().safeParse(handle.trim().toLowerCase())
  const handleError = parsed.success ? null : parsed.error.issues[0]?.message
  const [error, setError] = useState<string | null>(null)
  const publicAudience = audience === "public"
  const notice =
    settings.publication_version === PROFILE_PUBLICATION_V1.version
      ? PROFILE_PUBLICATION_V1
      : null

  async function save(visibility: "private" | "internal" | "public") {
    if (visibility !== "private" && (!notice || !parsed.success)) return
    setError(null)
    try {
      await update.mutateAsync({
        visibility,
        publication_version: settings.publication_version,
        ...(visibility !== "private" && parsed.success
          ? { handle: parsed.data }
          : {}),
      })
      toast.success(
        visibility === "private" ? "Profile is private." : "Profile published."
      )
      onClose()
    } catch (problem) {
      setError(
        apiErrorMessage(problem, "Could not save your choice. Try again.")
      )
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !update.isPending) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Choose who can find your profile</DialogTitle>
          <DialogDescription>
            {notice
              ? `${notice.summary[audience]} ${notice.summary.profile}`
              : "Refresh the page to review the current profile publication terms."}
          </DialogDescription>
        </DialogHeader>
        <label
          htmlFor={handleId}
          className="grid gap-1.5 text-body font-medium"
        >
          Profile handle
          <Input
            id={handleId}
            value={handle}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!parsed.success}
            onChange={(event) => {
              setHandle(event.target.value)
              setError(null)
            }}
          />
        </label>
        <p className="text-meta text-muted-foreground">
          You can change the handle before sharing it with this audience.
        </p>
        {error || handleError ? (
          <p role="alert" className="text-meta text-destructive">
            {error ?? handleError}
          </p>
        ) : null}
        <p className="text-meta text-muted-foreground">
          You can change visibility in settings. Read the{" "}
          <Link
            to="/privacy"
            hash={notice?.section.id}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            profile publication terms
          </Link>
          .
        </p>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={update.isPending}
            onClick={() => (offerPrivate ? void save("private") : onClose())}
          >
            {offerPrivate ? "Keep private" : "Cancel"}
          </Button>
          <Button
            disabled={!notice || !parsed.success || update.isPending}
            onClick={() => void save(audience)}
          >
            {publicAudience ? "Make profile public" : "Show profile to members"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
