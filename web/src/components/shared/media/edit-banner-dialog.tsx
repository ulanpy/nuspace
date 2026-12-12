import { Trash2Icon, UploadIcon } from "lucide-react"

import { ACCEPTED_IMAGE_TYPES } from "@/lib/media"
import { cn } from "@/lib/utils"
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

interface EditBannerDialogBodyProps {
  current: string | null
  title: string
  description: string
  emptyLabel: string
  targetWidth: number
  targetHeight: number
  aspectClassName: string
  isPending?: boolean
  onCancel: () => void
  onSave: (choice: ImageDraftChoice) => Promise<void> | void
}

function EditBannerDialogBody({
  current,
  title,
  description,
  emptyLabel,
  targetWidth,
  targetHeight,
  aspectClassName,
  isPending = false,
  onCancel,
  onSave,
}: EditBannerDialogBodyProps) {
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
    targetWidth,
    targetHeight,
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-2">
        <div
          className={cn(
            "w-full overflow-hidden rounded-lg border border-border bg-page/10",
            aspectClassName
          )}
        >
          <ResilientImage
            src={previewUrl}
            alt="Image preview"
            containerClassName="size-full"
            eager
            fallback={
              <span
                aria-hidden
                className="grid size-full place-items-center bg-page/10 text-caption text-muted-foreground"
              >
                {emptyLabel}
              </span>
            }
          />
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          className="sr-only"
          aria-label="Choose banner image"
          onChange={(event) => {
            void pickFile(event.target.files?.[0])
            event.target.value = ""
          }}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending || isProcessing}
            onClick={() => inputRef.current?.click()}
          >
            <UploadIcon aria-hidden />
            Upload image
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

export function EditBannerDialog({
  open,
  onOpenChange,
  current,
  title = "Edit banner",
  description = "Recommended: 1200 × 400 px (3:1). Other sizes are center-cropped to fit.",
  emptyLabel = "No banner",
  targetWidth = 1200,
  targetHeight = 400,
  aspectClassName = "aspect-3/1",
  isPending = false,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  current: string | null
  title?: string
  description?: string
  emptyLabel?: string
  targetWidth?: number
  targetHeight?: number
  aspectClassName?: string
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
      <DialogContent className="sm:max-w-lg">
        {open ? (
          <EditBannerDialogBody
            key={current ?? "none"}
            current={current}
            title={title}
            description={description}
            emptyLabel={emptyLabel}
            targetWidth={targetWidth}
            targetHeight={targetHeight}
            aspectClassName={aspectClassName}
            isPending={isPending}
            onCancel={() => onOpenChange(false)}
            onSave={onSave}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
