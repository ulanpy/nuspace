import { Trash2Icon, UploadIcon } from "lucide-react"

import { ACCEPTED_IMAGE_TYPES } from "@/lib/media"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  useCroppedImageDraft,
  type ImageDraftChoice,
} from "./use-cropped-image-draft"

interface EditAvatarDialogBodyProps {
  current: string | null
  initials: string
  isPending?: boolean
  onCancel: () => void
  onSave: (choice: ImageDraftChoice) => Promise<void> | void
}

function EditAvatarDialogBody({
  current,
  initials,
  isPending = false,
  onCancel,
  onSave,
}: EditAvatarDialogBodyProps) {
  const {
    inputRef,
    previewUrl,
    choice,
    error,
    isProcessing,
    pickFile,
    remove,
  } = useCroppedImageDraft({
    current,
    targetWidth: 400,
    targetHeight: 400,
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit Profile photo</DialogTitle>
        <DialogDescription>
          Recommended: 400 × 400 px (1:1). Other sizes are center-cropped to
          fit.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col items-center gap-4 py-2">
        <div className="size-28 overflow-hidden rounded-full border border-border bg-page/10">
          <ResilientImage
            src={previewUrl}
            alt="Avatar preview"
            containerClassName="size-full rounded-full"
            eager
            fallback={
              <span
                aria-hidden
                className="grid size-full place-items-center bg-page/15 text-headline text-page"
              >
                {initials}
              </span>
            }
          />
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          className="sr-only"
          aria-label="Choose profile photo"
          onChange={(event) => {
            void pickFile(event.target.files?.[0])
            event.target.value = ""
          }}
        />

        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending || isProcessing}
            onClick={() => inputRef.current?.click()}
          >
            <UploadIcon aria-hidden />
            Upload photo
          </Button>
          {previewUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isPending || isProcessing}
              onClick={remove}
            >
              <Trash2Icon aria-hidden />
              Remove
            </Button>
          ) : null}
        </div>

        {error ? (
          <p className="text-caption text-destructive">{error}</p>
        ) : null}
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="button"
          disabled={isPending || isProcessing || choice.kind === "unchanged"}
          onClick={() => {
            void onSave(choice)
          }}
        >
          {isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  )
}

export function EditAvatarDialog({
  open,
  onOpenChange,
  current,
  initials,
  isPending = false,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  current: string | null
  initials: string
  isPending?: boolean
  onSave: (choice: ImageDraftChoice) => Promise<void> | void
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isPending) return
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-md">
        {open ? (
          <EditAvatarDialogBody
            key={current ?? "none"}
            current={current}
            initials={initials}
            isPending={isPending}
            onCancel={() => onOpenChange(false)}
            onSave={onSave}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
