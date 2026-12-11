import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { ApiError } from "@/api/client"
import { apiErrorMessage } from "@/api/errors"
import { pageEditorConfig } from "@/components/shared/page-editor/config"
import { createBlankPageContent } from "@/components/shared/page-editor/components/_lib/blank"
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
import {
  pageTemplateQueryOptions,
  suggestAvailableSlugs,
  useCreatePage,
  type Page,
  type PageTemplateListItem,
  type PageVisibilityValue,
} from "@/lib/pages"
import { RESERVED_SLUGS, SLUG_PATTERN } from "@/lib/slug"
import { slugFromName } from "@/lib/user"

export type CreateSource =
  | { kind: "blank" }
  | { kind: "template"; template: PageTemplateListItem }
  | { kind: "page"; page: Page }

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
  const [description, setDescription] = useState("")
  const [slug, setSlug] = useState(initial.slug)
  const [slugEdited, setSlugEdited] = useState(initial.slugEdited)
  const [visibility, setVisibility] = useState<PageVisibilityValue>("public")
  const [takenSlugs, setTakenSlugs] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [submitError, setSubmitError] = useState<string | null>(null)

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

  const templateLoading =
    source.kind === "template" && templateQuery.isPending
  const templateError = source.kind === "template" && templateQuery.isError

  const canSubmit =
    name.trim().length > 0 &&
    isPatternValid &&
    !isReserved &&
    !isTaken &&
    !templateLoading &&
    !templateError &&
    !createPage.isPending

  const modeSummary =
    source.kind === "template"
      ? `Starts with "${source.template.name}" starter blocks and copy.`
      : source.kind === "page"
        ? `Copies layout from "${source.page.name}" with authored content cleared.`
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
    } else {
      pageContent = createBlankPageContent(name.trim())
    }

    const contentText = pageContentText(pageContent)
    const trimmedDescription = description.trim()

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
        items: [],
      })
      toast.success("Page created.")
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
        <Field>
          <FieldLabel htmlFor="create-page-name">Name</FieldLabel>
          <Input
            id="create-page-name"
            value={name}
            placeholder="Page name"
            onChange={(event) => {
              const next = event.target.value
              setName(next)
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

        <Field data-invalid={Boolean(slugError)}>
          <FieldLabel htmlFor="create-page-slug">Address</FieldLabel>
          <div className="flex items-center overflow-hidden rounded-lg border border-input bg-transparent focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
            <span className="shrink-0 border-r border-input bg-muted px-2.5 py-2 text-xs text-muted-foreground sm:text-sm">
              {MY_BASE_PREFIX}
            </span>
            <input
              id="create-page-slug"
              value={slug}
              placeholder="slug"
              aria-invalid={Boolean(slugError)}
              className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
              onChange={(event) => {
                setSlugEdited(true)
                setSlug(event.target.value.toLowerCase())
              }}
            />
          </div>

          {slugError ? <FieldError>{slugError}</FieldError> : null}

          {suggestions.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Available:</span>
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
            <span className="text-xs text-muted-foreground">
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
          <p className="text-xs text-destructive">
            Could not load template blocks. Try again.
          </p>
        ) : null}
        {submitError ? (
          <p className="text-xs text-destructive">{submitError}</p>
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
        : "blank"

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-lg">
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
