// Stands in for /my/p/$slug/settings (my.nuspace.kz/p/icpc-2026/settings).
// Mounted inside the unified `my` Site shell with Profile selected, matching
// Profile Settings in structure, controls, and visual rhythm.

import { useState, type ReactNode } from "react"

import {
  ArrowLeftIcon,
  CameraIcon,
  CheckIcon,
  CopyIcon,
  CrownIcon,
  PaletteIcon,
  Trash2Icon,
} from "lucide-react"

import type { PageVisibilityValue } from "@/lib/pages/types"
import { SLUG_PATTERN } from "@/lib/slug"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { VisibilityPicker } from "@/components/shared/pages/visibility-picker"
import { SettingsSection } from "@/components/shared/settings/settings-section"
import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"

import { SignedInToggle } from "../components/signed-in"
import {
  EditBannerDialog,
  MY_OWNED_PAGES,
  MY_RESERVED_WORDS,
  MyHostShell,
} from "./my-host.wb.demo"

const TABS = ["general", "admin-controls"] as const

const PAGE = MY_OWNED_PAGES[0]

const ADMIN_LINK = "https://my.nuspace.kz/p/icpc-2026?admin=4f1c2a"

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

export default function PageSettings() {
  const [signedIn, setSignedIn] = useState(true)
  const [tab, setTab] = useState<(typeof TABS)[number]>("general")
  const [name, setName] = useState(PAGE.name)
  const [description, setDescription] = useState(PAGE.description ?? "")
  const [slug, setSlug] = useState(PAGE.slug)
  const [savedSlug, setSavedSlug] = useState(PAGE.slug)
  const [visibility, setVisibility] = useState<PageVisibilityValue>(
    PAGE.visibility
  )
  const [banner, setBanner] = useState<string | null>(PAGE.banner)
  const [bannerDialogOpen, setBannerDialogOpen] = useState(false)
  const [bannerDialogKey, setBannerDialogKey] = useState(0)
  const [copied, setCopied] = useState(false)

  const cleanSlug = slug.trim().toLowerCase()
  let slugError: string | null = null
  if (cleanSlug.length === 0) {
    slugError = "Address cannot be empty."
  } else if (cleanSlug.length < 3 || cleanSlug.length > 50) {
    slugError = "Slug must be 3–50 characters."
  } else if (!SLUG_PATTERN.test(cleanSlug)) {
    slugError = "Use lowercase letters, digits, and single hyphens."
  } else if (MY_RESERVED_WORDS.includes(cleanSlug)) {
    slugError = `"${cleanSlug}" is reserved.`
  }

  const copyAdminLink = () => {
    navigator.clipboard
      .writeText(ADMIN_LINK)
      .then(() => {
        setCopied(true)
        window.setTimeout(() => {
          setCopied(false)
        }, 1600)
      })
      .catch(() => {})
  }

  return (
    <>
      <MyHostShell
        activeSection="profile"
        signedIn={signedIn}
        gated
        onSignOut={() => setSignedIn(false)}
        onSignIn={() => setSignedIn(true)}
      >
        <Breadcrumb className="mb-3">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="?c=my-u-aigerb">Profile</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Page Settings</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <Page
          title="Page Settings"
          description={`${name || PAGE.name} · /p/${savedSlug}`}
          actions={
            <>
              <PageAction
                icon={ArrowLeftIcon}
                variant="secondary"
                href="?c=my-u-aigerb"
              >
                Back to Profile
              </PageAction>
              <PageAction icon={PaletteIcon} href="?c=p-icpc-2026-editor">
                Design page
              </PageAction>
            </>
          }
        >
          <Tabs
            value={tab}
            onValueChange={(next) => {
              setTab(next === "admin-controls" ? "admin-controls" : "general")
            }}
          >
            <TabsList variant="line" aria-label="Page settings sections">
              <TabsTrigger value="general">General</TabsTrigger>
              <TabsTrigger value="admin-controls">Admin controls</TabsTrigger>
            </TabsList>
          </Tabs>

          {tab === "general" ? (
            <>
              <SettingsSection title="Page">
                <ItemGroup>
                  <FieldRow label="Name">
                    <Input
                      value={name}
                      aria-label="Page name"
                      onChange={(event) => {
                        setName(event.target.value)
                      }}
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
                      onChange={(event) => {
                        setDescription(event.target.value)
                      }}
                    />
                  </FieldRow>

                  <Item variant="muted">
                    <ItemContent>
                      <ItemTitle>Address</ItemTitle>
                      <ItemDescription className="line-clamp-none">
                        Global link at my.nuspace.kz/p/{cleanSlug || "…"}
                      </ItemDescription>

                      <Input
                        value={slug}
                        aria-label="Page address"
                        aria-invalid={Boolean(slugError)}
                        className="mt-2 max-w-60 bg-background"
                        onChange={(event) => {
                          setSlug(event.target.value.toLowerCase())
                        }}
                      />

                      {slugError ? (
                        <p className="mt-1.5 text-xs text-destructive">
                          {slugError}
                        </p>
                      ) : null}
                    </ItemContent>
                    <ItemActions className="ml-auto">
                      <Button
                        size="sm"
                        disabled={Boolean(slugError)}
                        onClick={() => setSavedSlug(cleanSlug)}
                      >
                        <CheckIcon aria-hidden />
                        Save
                      </Button>
                    </ItemActions>
                  </Item>

                  <Item variant="muted">
                    <div className="aspect-3/1 w-28 shrink-0 overflow-hidden rounded-md border border-border bg-page/10">
                      <ResilientImage
                        src={banner}
                        alt="Page banner"
                        containerClassName="size-full"
                        fallback={
                          <span
                            aria-hidden
                            className="block size-full bg-page/10"
                          />
                        }
                      />
                    </div>
                    <ItemContent>
                      <ItemTitle>Banner</ItemTitle>
                      <ItemDescription className="line-clamp-none">
                        Recommended: 1200 × 400 px (3:1).
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions className="ml-auto">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setBannerDialogKey((k) => k + 1)
                          setBannerDialogOpen(true)
                        }}
                      >
                        <CameraIcon aria-hidden />
                        Edit banner
                      </Button>
                    </ItemActions>
                  </Item>

                  <Item variant="muted">
                    <ItemContent>
                      <ItemTitle id="page-visibility-label">
                        Visibility
                      </ItemTitle>
                      <ItemDescription className="line-clamp-none">
                        {visibility === "private"
                          ? "Only you and Page admins can open this Page."
                          : visibility === "internal"
                            ? "Visible to signed-in NU members."
                            : "Visible to everyone."}
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions className="ml-auto">
                      <VisibilityPicker
                        value={visibility}
                        onValueChange={setVisibility}
                        idPrefix="page-visibility-label"
                      />
                    </ItemActions>
                  </Item>
                </ItemGroup>
              </SettingsSection>

              <SettingsSection title="Danger zone">
                <Item
                  variant="outline"
                  className="border-destructive/30 bg-destructive/5"
                >
                  <ItemContent>
                    <ItemTitle>Delete this Page</ItemTitle>
                    <ItemDescription className="line-clamp-none">
                      Removes the Page and its images for everyone.
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Button
                      variant="outline"
                      className="shrink-0 text-destructive hover:text-destructive"
                    >
                      <Trash2Icon aria-hidden />
                      Delete Page
                    </Button>
                  </ItemActions>
                </Item>
              </SettingsSection>
            </>
          ) : (
            <>
              <SettingsSection title="Admin access link">
                <ItemGroup>
                  <Item variant="muted">
                    <ItemContent>
                      <ItemTitle>Invite link</ItemTitle>
                      <ItemDescription className="line-clamp-none">
                        Anyone signed in who opens this link becomes an admin.
                      </ItemDescription>
                      <Input
                        readOnly
                        value={ADMIN_LINK}
                        aria-label="Admin access link"
                        className="mt-2 font-mono text-xs"
                      />
                    </ItemContent>
                    <ItemActions className="ml-auto">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={copyAdminLink}
                      >
                        {copied ? (
                          <CheckIcon aria-hidden />
                        ) : (
                          <CopyIcon aria-hidden />
                        )}
                        {copied ? "Copied" : "Copy link"}
                      </Button>
                    </ItemActions>
                  </Item>
                </ItemGroup>
              </SettingsSection>

              <SettingsSection title="Admins">
                <ItemGroup>
                  <Item variant="muted">
                    <ItemContent>
                      <ItemTitle>Aiger Bergenov</ItemTitle>
                      <ItemDescription>
                        aiger.bergenov@nu.edu.kz
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions className="ml-auto">
                      <Badge variant="secondary">
                        <CrownIcon aria-hidden />
                        Owner
                      </Badge>
                    </ItemActions>
                  </Item>

                  <Item variant="muted">
                    <ItemContent>
                      <ItemTitle>Aiza Tursyn</ItemTitle>
                      <ItemDescription>aiza.t@nu.edu.kz</ItemDescription>
                    </ItemContent>
                    <ItemActions className="ml-auto">
                      <Button size="sm" variant="outline">
                        Remove
                      </Button>
                    </ItemActions>
                  </Item>
                </ItemGroup>
              </SettingsSection>
            </>
          )}
        </Page>

        <EditBannerDialog
          key={`page-banner-${bannerDialogKey}`}
          open={bannerDialogOpen}
          onOpenChange={setBannerDialogOpen}
          current={banner}
          description="Recommended: 1200 × 400 px (3:1). Other sizes are center-cropped to fit."
          onSave={setBanner}
        />
      </MyHostShell>

      <SignedInToggle signedIn={signedIn} onToggle={setSignedIn} />
    </>
  )
}
