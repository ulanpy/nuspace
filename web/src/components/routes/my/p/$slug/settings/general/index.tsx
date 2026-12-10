import { useState, type ReactNode } from "react"
import { useNavigate } from "@tanstack/react-router"
import { CameraIcon, CheckIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EditBannerDialog } from "@/components/shared/media/edit-banner-dialog"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import type { ImageDraftChoice } from "@/components/shared/media/use-cropped-image-draft"
import { visibilityCopy } from "@/components/shared/pages/visibilities"
import { VisibilityPicker } from "@/components/shared/pages/visibility-picker"
import { SettingsSection } from "@/components/shared/settings/settings-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { Textarea } from "@/components/ui/textarea"
import { useCurrentUser } from "@/hooks/use-session"
import { selectMedia } from "@/lib/media"
import {
  canEditField,
  pageAddress,
  toPageUploadItems,
  useDeletePage,
  useUpdatePage,
  type Page as PageEntity,
  type PageUpdate,
  type PageVisibilityValue,
} from "@/lib/pages"
import { slugSchema } from "@/lib/slug"

function FieldRow({
  label,
  description,
  children,
}: {
  label: string
  description?: ReactNode
  children: ReactNode
}) {
  return (
    <Item variant="muted">
      <ItemContent>
        <ItemTitle>{label}</ItemTitle>
        {description ? (
          <ItemDescription className="line-clamp-none">
            {description}
          </ItemDescription>
        ) : null}
        <div className="mt-2">{children}</div>
      </ItemContent>
    </Item>
  )
}

function RenameWarning({ from, to }: { from: string; to: string }) {
  const hostname = window.location.hostname
  return (
    <>
      The page moves from{" "}
      <span className="font-medium break-all text-foreground">
        {pageAddress(from, hostname)}
      </span>{" "}
      to{" "}
      <span className="font-medium break-all text-foreground">
        {pageAddress(to, hostname)}
      </span>
      . Every existing link to the old address will stop working, and nothing
      will redirect it. That includes admin-invite links you have already sent:
      copy the link again from Admin controls and resend it.
    </>
  )
}

export function GeneralSettings({ page }: { page: PageEntity }) {
  const me = useCurrentUser()
  const navigate = useNavigate()
  const updatePage = useUpdatePage()
  const deletePage = useDeletePage()

  const existingBanner = selectMedia(page.media, "banner")

  const [name, setName] = useState(page.name)
  const [description, setDescription] = useState(page.description ?? "")
  const [slug, setSlug] = useState(page.slug)
  const [visibility, setVisibility] = useState<PageVisibilityValue>(
    page.visibility
  )
  const [bannerDialogOpen, setBannerDialogOpen] = useState(false)
  const [pendingRename, setPendingRename] = useState<PageUpdate | null>(null)
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)

  const canEditName = canEditField(page, "name")
  const canEditDescription = canEditField(page, "description")
  const canEditSlug = canEditField(page, "slug")
  const canEditVisibility = canEditField(page, "visibility")

  const cleanName = name.trim()
  const cleanDescription = description.trim()
  const cleanSlug = slug.trim().toLowerCase()

  const parsedSlug = slugSchema().safeParse(cleanSlug)
  const slugError = !canEditSlug
    ? null
    : cleanSlug.length === 0
      ? "Address cannot be empty."
      : parsedSlug.success
        ? null
        : (parsedSlug.error.issues[0]?.message ?? "Check this slug.")

  const hasDetailChanges =
    (canEditName && cleanName !== page.name) ||
    (canEditDescription &&
      (cleanDescription || null) !== (page.description ?? null)) ||
    (canEditSlug && cleanSlug !== page.slug)

  const saveDetails = (update: PageUpdate) => {
    const loading = toast.loading("Saving page…")
    updatePage.mutate(
      { slug: page.slug, id: page.id, body: update, items: [] },
      {
        onSuccess: (result) => {
          setPendingRename(null)
          toast.success("Page updated.", { id: loading })
          const currentSlug = result.entity.slug ?? page.slug
          if (currentSlug !== page.slug) {
            void navigate({
              to: "/my/p/$slug/settings",
              params: { slug: currentSlug },
              replace: true,
            })
          }
        },
        onError: (error) => {
          toast.error(apiErrorMessage(error, "Could not save. Try again."), {
            id: loading,
          })
        },
      }
    )
  }

  const handleSaveDetails = () => {
    if (cleanName.length === 0 || slugError) return
    const update: PageUpdate = {}
    if (canEditName && cleanName !== page.name) update.name = cleanName
    if (
      canEditDescription &&
      (cleanDescription || null) !== (page.description ?? null)
    ) {
      update.description = cleanDescription || null
    }
    if (canEditSlug && cleanSlug !== page.slug) {
      update.slug = cleanSlug
      setPendingRename(update)
      return
    }
    if (Object.keys(update).length > 0) saveDetails(update)
  }

  const saveVisibility = (next: PageVisibilityValue) => {
    if (next === visibility || !canEditVisibility) return
    const previous = visibility
    setVisibility(next)
    updatePage.mutate(
      { slug: page.slug, id: page.id, body: { visibility: next }, items: [] },
      {
        onSuccess: () => {
          toast.success("Visibility updated.")
        },
        onError: (error) => {
          setVisibility(previous)
          toast.error(
            apiErrorMessage(error, "Could not change visibility. Try again.")
          )
        },
      }
    )
  }

  const saveBanner = async (choice: ImageDraftChoice) => {
    if (choice.kind === "unchanged") {
      setBannerDialogOpen(false)
      return
    }
    const deletedIds = existingBanner ? [existingBanner.id] : undefined
    const update: PageUpdate = deletedIds ? { media_ids_to_delete: deletedIds } : {}
    const items =
      choice.kind === "upload" ? toPageUploadItems([], [choice.file]) : []

    try {
      await updatePage.mutateAsync({
        slug: page.slug,
        id: page.id,
        body: update,
        items,
      })
      toast.success(
        choice.kind === "remove" ? "Thumbnail removed." : "Thumbnail updated."
      )
      setBannerDialogOpen(false)
    } catch (error) {
      toast.error(
        apiErrorMessage(error, "Could not update thumbnail. Try again.")
      )
    }
  }

  const detailsActions =
    canEditName || canEditDescription || canEditSlug ? (
      <Button
        type="button"
        size="sm"
        disabled={
          cleanName.length === 0 ||
          Boolean(slugError) ||
          !hasDetailChanges ||
          updatePage.isPending
        }
        onClick={handleSaveDetails}
      >
        <CheckIcon aria-hidden />
        Save
      </Button>
    ) : undefined

  return (
    <>
      <SettingsSection title="Page" actions={detailsActions}>
        <ItemGroup>
          <FieldRow label="Name">
            <Input
              value={name}
              aria-label="Page name"
              disabled={!canEditName}
              onChange={(event) => setName(event.target.value)}
            />
          </FieldRow>

          <FieldRow
            label="Description"
            description="Shown on Page cards and link previews."
          >
            <Textarea
              value={description}
              aria-label="Page description"
              rows={2}
              maxLength={300}
              disabled={!canEditDescription}
              onChange={(event) => setDescription(event.target.value)}
            />
          </FieldRow>

          <Item variant="muted">
            <ItemContent>
              <ItemTitle>Address</ItemTitle>
              <ItemDescription className="line-clamp-none">
                Global link at{" "}
                {pageAddress(cleanSlug || "...", window.location.hostname)}
              </ItemDescription>

              <Input
                value={slug}
                aria-label="Page address"
                aria-invalid={Boolean(slugError)}
                disabled={!canEditSlug}
                autoComplete="off"
                spellCheck={false}
                className="mt-2 max-w-60 bg-background"
                onChange={(event) => setSlug(event.target.value.toLowerCase())}
              />

              {slugError ? (
                <p className="mt-1.5 text-xs text-destructive">{slugError}</p>
              ) : null}
            </ItemContent>
          </Item>

          <Item variant="muted">
            <div className="aspect-video w-28 shrink-0 overflow-hidden rounded-md border border-border bg-page/10">
              <ResilientImage
                src={existingBanner?.url ?? null}
                alt="Page thumbnail"
                containerClassName="size-full"
                fallback={
                  <span aria-hidden className="block size-full bg-page/10" />
                }
              />
            </div>
            <ItemContent>
              <ItemTitle>Thumbnail</ItemTitle>
              <ItemDescription className="line-clamp-none">
                Recommended: 640 × 360 px (16:9).
              </ItemDescription>
            </ItemContent>
            <ItemActions className="ml-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setBannerDialogOpen(true)}
              >
                <CameraIcon aria-hidden />
                Edit thumbnail
              </Button>
            </ItemActions>
          </Item>

          {canEditVisibility ? (
            <Item variant="muted">
              <ItemContent>
                <ItemTitle id="page-visibility-label">Visibility</ItemTitle>
                <ItemDescription className="line-clamp-none">
                  {visibilityCopy(visibility).description}
                </ItemDescription>
              </ItemContent>
              <ItemActions className="ml-auto">
                <VisibilityPicker
                  value={visibility}
                  onValueChange={saveVisibility}
                  disabled={updatePage.isPending}
                  idPrefix="page-visibility-label"
                />
              </ItemActions>
            </Item>
          ) : null}
        </ItemGroup>
      </SettingsSection>

      {page.permissions.can_delete ? (
        <SettingsSection title="Danger zone">
          <Item
            variant="outline"
            className="border-destructive/30 bg-destructive/5"
          >
            <ItemContent>
              <ItemTitle>Delete this Page</ItemTitle>
              <ItemDescription className="line-clamp-none">
                Removes the Page and its images for everyone. Its events are not
                deleted with it.
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                type="button"
                variant="outline"
                className="shrink-0 text-destructive hover:text-destructive"
                onClick={() => setIsConfirmingDelete(true)}
              >
                <Trash2Icon aria-hidden />
                Delete Page
              </Button>
            </ItemActions>
          </Item>
        </SettingsSection>
      ) : null}

      <EditBannerDialog
        open={bannerDialogOpen}
        onOpenChange={setBannerDialogOpen}
        current={existingBanner?.url ?? null}
        title="Edit thumbnail"
        description="Recommended: 640 × 360 px (16:9). Other sizes are center-cropped to fit."
        emptyLabel="No thumbnail"
        targetWidth={640}
        targetHeight={360}
        aspectClassName="aspect-video"
        isPending={updatePage.isPending}
        onSave={saveBanner}
      />

      <ConfirmDialog
        open={isConfirmingDelete}
        onOpenChange={setIsConfirmingDelete}
        title="Delete this Page?"
        description={`"${page.name}" and its images will be removed for everyone. Its events are not deleted with it.`}
        confirmLabel="Delete Page"
        isPending={deletePage.isPending}
        onConfirm={() => {
          deletePage.mutate(page.slug, {
            onSuccess: () => {
              setIsConfirmingDelete(false)
              toast.success("Page deleted.")
              void navigate({
                to: "/my/u/$handle",
                params: { handle: me.handle },
              })
            },
            onError: (error) => {
              toast.error(
                apiErrorMessage(error, "Could not delete Page. Try again.")
              )
            },
          })
        }}
      />

      <ConfirmDialog
        open={pendingRename !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRename(null)
        }}
        title="Change this page's address?"
        description={
          pendingRename?.slug ? (
            <RenameWarning from={page.slug} to={pendingRename.slug} />
          ) : null
        }
        confirmLabel="Change address"
        isPending={updatePage.isPending}
        onConfirm={() => {
          if (pendingRename) saveDetails(pendingRename)
        }}
      />
    </>
  )
}
