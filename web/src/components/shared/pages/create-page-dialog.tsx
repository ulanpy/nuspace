import { useRef, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { FileTextIcon, Trash2Icon, UploadIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { ApiError } from "@/api/client"
import { apiErrorMessage } from "@/api/errors"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { useCroppedImageDraft } from "@/components/shared/media/use-cropped-image-draft"
import { pageEditorConfig } from "@/components/shared/page-editor/config"
import { createBlankPageContent } from "@/components/shared/page-editor/components/_lib/blank"
import {
  parseMarkdownToPuck,
  titleFromFilename,
  type MarkdownImportResult,
  type MarkdownImportSummary,
} from "@/components/shared/page-editor/components/_lib/markdown"
import { applyTemplate } from "@/components/shared/page-editor/components/_lib/template"
import { pageContentText } from "@/components/shared/page-editor/blocks/_lib/content-text"
import { VisibilityPicker } from "@/components/shared/pages/visibility-picker"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { hostOf, serviceByKey } from "@/lib/hosts"
import { ACCEPTED_IMAGE_TYPES } from "@/lib/media"
import {
  pageTemplateQueryOptions,
  suggestAvailableSlugs,
  toPageUploadItems,
  useCreatePage,
  type Page,
  type PageTemplateListItem,
  type PageVisibilityValue,
} from "@/lib/pages"
import { RESERVED_SLUGS, SLUG_PATTERN } from "@/lib/slug"
import { slugFromName } from "@/lib/user"

export type CreateSource =
  | { kind: "blank" }
  | { kind: "markdown" }
  | { kind: "template"; template: PageTemplateListItem }
  | { kind: "page"; page: Page }

const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024

function formatMarkdownSummary(summary: MarkdownImportSummary): string {
  const parts: string[] = []
  if (summary.headings > 0) {
    parts.push(
      `${summary.headings} ${summary.headings === 1 ? "heading" : "headings"}`
    )
  }
  if (summary.tables > 0) {
    parts.push(`${summary.tables} ${summary.tables === 1 ? "table" : "tables"}`)
  }
  if (summary.codeBlocks > 0) {
    parts.push(
      `${summary.codeBlocks} ${summary.codeBlocks === 1 ? "code block" : "code blocks"}`
    )
  }
  if (summary.videos > 0) {
    parts.push(`${summary.videos} ${summary.videos === 1 ? "video" : "videos"}`)
  }
  if (summary.richTextBlocks > 0) {
    parts.push(
      `${summary.richTextBlocks} ${summary.richTextBlocks === 1 ? "text section" : "text sections"}`
    )
  }
  const base = `${summary.blockCount} ${summary.blockCount === 1 ? "block" : "blocks"}`
  return parts.length > 0 ? `${base}: ${parts.join(", ")}` : base
}

const MY_BASE_PREFIX = `${serviceByKey("my").hosts[hostOf(window.location.hostname)?.environment ?? "production"]}/p/`

function initialValues(
  source: CreateSource,
  ownerHandle?: string
): { name: string; slug: string; slugEdited: boolean } {
  const prefix = ownerHandle ? `${ownerHandle}-` : ""
  if (source.kind === "template") {
    return {
      name: source.template.name,
      slug: `${prefix}${source.template.slug}`.slice(0, 50).replace(/-+$/, ""),
      slugEdited: true,
    }
  }
  if (source.kind === "page") {
    return {
      name: `${source.page.name} Copy`,
      slug: `${prefix}${source.page.slug}`.slice(0, 50).replace(/-+$/, ""),
      slugEdited: true,
    }
  }
  return { name: "", slug: "", slugEdited: false }
}

function CreatePageDialogBody({
  source,
  ownerHandle,
  onClose,
}: {
  source: CreateSource
  ownerHandle?: string
  onClose: () => void
}) {
  const navigate = useNavigate()
  const createPage = useCreatePage()
  const initial = initialValues(source, ownerHandle)

  const [name, setName] = useState(initial.name)
  const [nameEdited, setNameEdited] = useState(initial.name.length > 0)
  const [description, setDescription] = useState("")
  const [slug, setSlug] = useState(initial.slug)
  const [slugEdited, setSlugEdited] = useState(initial.slugEdited)
  const [visibility, setVisibility] = useState<PageVisibilityValue>("public")
  const [takenSlugs, setTakenSlugs] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [markdownFileName, setMarkdownFileName] = useState<string | null>(null)
  const [markdownResult, setMarkdownResult] =
    useState<MarkdownImportResult | null>(null)
  const [markdownError, setMarkdownError] = useState<string | null>(null)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const {
    inputRef: thumbnailInputRef,
    previewUrl: thumbnailPreviewUrl,
    choice: thumbnailChoice,
    error: thumbnailError,
    isProcessing: isProcessingThumbnail,
    pickFile: pickThumbnailFile,
    remove: removeThumbnail,
  } = useCroppedImageDraft({
    current: null,
    targetWidth: 640,
    targetHeight: 360,
  })

  const handleMarkdownFile = async (file: File | undefined) => {
    if (!file) return
    setMarkdownError(null)
    if (file.size > MAX_MARKDOWN_BYTES) {
      setMarkdownFileName(null)
      setMarkdownResult(null)
      setMarkdownError("Markdown file must be 2 MB or smaller.")
      return
    }
    try {
      const text = await file.text()
      if (!text.trim()) {
        setMarkdownFileName(null)
        setMarkdownResult(null)
        setMarkdownError("The selected Markdown file is empty.")
        return
      }
      const fallbackTitle = titleFromFilename(file.name)
      const parsed = parseMarkdownToPuck(text, { fallbackTitle })
      setMarkdownFileName(file.name)
      setMarkdownResult(parsed)

      const suggestedName = parsed.title || fallbackTitle
      if (!nameEdited && suggestedName) {
        setName(suggestedName)
        if (!slugEdited) {
          setSlug(slugFromName(suggestedName))
        }
      }
      if (!description.trim() && parsed.description) {
        setDescription(parsed.description.slice(0, 300))
      }
    } catch {
      setMarkdownFileName(null)
      setMarkdownResult(null)
      setMarkdownError("Could not read that Markdown file.")
    }
  }

  const clearMarkdownFile = () => {
    setMarkdownFileName(null)
    setMarkdownResult(null)
    setMarkdownError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  const templateQuery = useQuery({
    ...pageTemplateQueryOptions(
      source.kind === "template" ? source.template.slug : ""
    ),
    enabled: source.kind === "template",
  })

  const normalizedSlug = slug.trim().toLowerCase()
  const isReserved = RESERVED_SLUGS.includes(normalizedSlug)
  const isTaken = takenSlugs.has(normalizedSlug)
  const isPatternValid =
    normalizedSlug.length >= 3 &&
    normalizedSlug.length <= 50 &&
    SLUG_PATTERN.test(normalizedSlug)

  let slugError: string | null = null
  if (normalizedSlug.length > 0) {
    if (normalizedSlug.length < 3 || normalizedSlug.length > 50) {
      slugError = "Slug must be 3–50 characters."
    } else if (!SLUG_PATTERN.test(normalizedSlug)) {
      slugError = "Use lowercase letters, digits, and single hyphens."
    } else if (isReserved) {
      slugError = `"${normalizedSlug}" is reserved.`
    } else if (isTaken) {
      slugError = `"${normalizedSlug}" is already taken.`
    }
  }

  const suggestions = isTaken
    ? suggestAvailableSlugs(
        normalizedSlug,
        ownerHandle,
        takenSlugs,
        RESERVED_SLUGS
      )
    : []

  const templateLoading = source.kind === "template" && templateQuery.isPending
  const templateError = source.kind === "template" && templateQuery.isError

  const canSubmit =
    name.trim().length > 0 &&
    isPatternValid &&
    !isReserved &&
    !isTaken &&
    !templateLoading &&
    !templateError &&
    !isProcessingThumbnail &&
    (source.kind !== "markdown" || Boolean(markdownResult)) &&
    !createPage.isPending

  const modeSummary =
    source.kind === "template"
      ? `Starts with "${source.template.name}" starter blocks and copy.`
      : source.kind === "page"
        ? `Copies layout from "${source.page.name}" with authored content cleared.`
        : source.kind === "markdown"
          ? "Upload a Markdown file (.md, .markdown) to create an editable Page."
          : "Starts with an empty canvas."

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return
    setSubmitError(null)

    let pageContent: Record<string, unknown>
    if (source.kind === "template" && templateQuery.data) {
      pageContent = templateQuery.data.page_content
    } else if (source.kind === "page") {
      pageContent = applyTemplate(source.page.page_content, pageEditorConfig)
    } else if (source.kind === "markdown" && markdownResult) {
      pageContent = markdownResult.data
    } else {
      pageContent = createBlankPageContent(name.trim())
    }

    const contentText = pageContentText(pageContent)
    const trimmedDescription = description.trim()

    const items =
      thumbnailChoice.kind === "upload"
        ? toPageUploadItems([], [thumbnailChoice.file])
        : []

    try {
      const result = await createPage.mutateAsync({
        body: {
          name: name.trim(),
          description: trimmedDescription || null,
          slug: normalizedSlug,
          page_content: pageContent,
          content_text: contentText,
          visibility,
          owner: "me",
        },
        items,
      })
      if (result.mediaStatus === "failed") {
        toast.warning(
          "Page created, but the thumbnail didn't upload. Add it in Page settings."
        )
      } else {
        toast.success("Page created.")
      }
      onClose()
      void navigate({
        to: "/my/p/$slug/edit",
        params: { slug: result.entity.slug },
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setTakenSlugs((prev) => new Set(prev).add(normalizedSlug))
        return
      }
      setSubmitError(
        apiErrorMessage(error, "Could not create Page. Try again.")
      )
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Create Page</DialogTitle>
        <DialogDescription>{modeSummary}</DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4">
        {source.kind === "markdown" ? (
          <Field data-invalid={Boolean(markdownError)}>
            <FieldLabel htmlFor="create-page-markdown-file">
              Markdown file
            </FieldLabel>
            <input
              ref={fileInputRef}
              id="create-page-markdown-file"
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              className="sr-only"
              onChange={(event) => {
                void handleMarkdownFile(event.currentTarget.files?.[0])
              }}
            />

            {markdownResult && markdownFileName ? (
              <div className="flex items-start justify-between gap-3 rounded-panel border border-border bg-muted/40 p-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <FileTextIcon
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-body font-medium text-foreground">
                      {markdownFileName}
                    </p>
                    <p className="text-meta text-muted-foreground">
                      {formatMarkdownSummary(markdownResult.summary)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Change
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Remove Markdown file"
                    onClick={clearMarkdownFile}
                  >
                    <XIcon />
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(event) => {
                  event.preventDefault()
                  setIsDraggingFile(true)
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setIsDraggingFile(false)
                  void handleMarkdownFile(event.dataTransfer.files?.[0])
                }}
                className={
                  isDraggingFile
                    ? "flex w-full flex-col items-center justify-center gap-1.5 rounded-panel border border-dashed border-ring bg-accent/40 px-4 py-5 text-center transition-colors"
                    : "flex w-full flex-col items-center justify-center gap-1.5 rounded-panel border border-dashed border-border bg-muted/40 px-4 py-5 text-center transition-colors hover:border-ring/60 hover:bg-muted/70"
                }
              >
                <UploadIcon
                  className="size-5 text-muted-foreground"
                  aria-hidden
                />
                <span className="text-body font-medium text-foreground">
                  Choose or drop a Markdown file
                </span>
                <span className="text-meta text-muted-foreground">
                  Supports .md and .markdown with headings, tables, code, and
                  LaTeX math
                </span>
              </button>
            )}

            {markdownError ? <FieldError>{markdownError}</FieldError> : null}
          </Field>
        ) : null}

        <Field>
          <FieldLabel htmlFor="create-page-name">Name</FieldLabel>
          <Input
            id="create-page-name"
            value={name}
            placeholder="Page name"
            onChange={(event) => {
              const next = event.target.value
              setName(next)
              setNameEdited(next.trim().length > 0)
              if (!slugEdited) {
                setSlug(slugFromName(next))
              }
            }}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="create-page-description">
            Description{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </FieldLabel>
          <Textarea
            id="create-page-description"
            value={description}
            rows={2}
            maxLength={300}
            placeholder="Shown on Page cards and link previews."
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>

        <Field data-invalid={Boolean(thumbnailError)}>
          <FieldLabel htmlFor="create-page-thumbnail">
            Thumbnail{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </FieldLabel>
          <input
            ref={thumbnailInputRef}
            id="create-page-thumbnail"
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(",")}
            className="sr-only"
            onChange={(event) => {
              void pickThumbnailFile(event.target.files?.[0])
              event.target.value = ""
            }}
          />
          <div className="flex items-center gap-3">
            <div className="aspect-video w-28 shrink-0 overflow-hidden rounded-tile border border-border bg-muted">
              <ResilientImage
                src={thumbnailPreviewUrl}
                alt="Thumbnail preview"
                containerClassName="size-full"
                eager
                fallback={
                  <span
                    aria-hidden
                    className="grid size-full place-items-center bg-muted text-caption text-muted-foreground"
                  >
                    No thumbnail
                  </span>
                }
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={createPage.isPending || isProcessingThumbnail}
                  onClick={() => thumbnailInputRef.current?.click()}
                >
                  <UploadIcon aria-hidden />
                  {thumbnailPreviewUrl ? "Change image" : "Upload image"}
                </Button>
                {thumbnailPreviewUrl ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={createPage.isPending || isProcessingThumbnail}
                    onClick={removeThumbnail}
                  >
                    <Trash2Icon aria-hidden />
                    Remove
                  </Button>
                ) : null}
              </div>
              <p className="text-meta text-muted-foreground">
                Recommended: 640 × 360 px (16:9). Other sizes are center-cropped
                to fit.
              </p>
            </div>
          </div>
          {thumbnailError ? <FieldError>{thumbnailError}</FieldError> : null}
        </Field>

        <Field data-invalid={Boolean(slugError)}>
          <FieldLabel htmlFor="create-page-slug">Address</FieldLabel>
          <div className="flex items-center overflow-hidden rounded-control border border-input bg-transparent focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
            <span className="shrink-0 border-r border-input bg-muted px-2.5 py-2 text-caption text-muted-foreground sm:text-body">
              {MY_BASE_PREFIX}
            </span>
            <input
              id="create-page-slug"
              value={slug}
              placeholder="slug"
              aria-invalid={Boolean(slugError)}
              className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-body outline-none placeholder:text-muted-foreground"
              onChange={(event) => {
                setSlugEdited(true)
                setSlug(event.target.value.toLowerCase())
              }}
            />
          </div>

          {slugError ? <FieldError>{slugError}</FieldError> : null}

          {suggestions.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-caption text-muted-foreground">
                Available:
              </span>
              {suggestions.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    setSlugEdited(true)
                    setSlug(suggestion)
                  }}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          ) : null}
        </Field>

        <Field>
          <FieldLabel htmlFor="create-page-visibility">Visibility</FieldLabel>
          <div className="flex items-center justify-between gap-4">
            <span className="text-meta text-muted-foreground">
              Who can open this Page.
            </span>
            <VisibilityPicker
              value={visibility}
              onValueChange={setVisibility}
              idPrefix="create-page-visibility"
            />
          </div>
        </Field>

        {templateError ? (
          <p className="text-meta text-destructive">
            Could not load template blocks. Try again.
          </p>
        ) : null}
        {submitError ? (
          <p className="text-meta text-destructive">{submitError}</p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={createPage.isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={!canSubmit}>
            {createPage.isPending
              ? "Creating…"
              : templateLoading
                ? "Loading template…"
                : "Create"}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

export function CreatePageDialog({
  open,
  onOpenChange,
  source,
  ownerHandle,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  source: CreateSource | null
  ownerHandle?: string
}) {
  const sourceKey =
    source?.kind === "template"
      ? `template:${source.template.slug}`
      : source?.kind === "page"
        ? `page:${source.page.slug}`
        : source?.kind === "markdown"
          ? "markdown"
          : "blank"

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        {open && source ? (
          <CreatePageDialogBody
            key={sourceKey}
            source={source}
            ownerHandle={ownerHandle}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
