// Stands in for /my/settings (my.nuspace.kz/settings).

import { useState } from "react"

import { ArrowLeftIcon, CheckIcon } from "lucide-react"

import type { PageVisibilityValue } from "@/lib/pages/types"
import { SLUG_PATTERN } from "@/lib/slug"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { VisibilityPicker } from "@/components/shared/pages/visibility-picker"
import { SettingsSection } from "@/components/shared/settings/settings-section"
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
import { Switch } from "@/components/ui/switch"

import { SignedInToggle } from "../components/signed-in"
import {
  ME_ACCOUNT,
  ME_PROFILE,
  MY_RESERVED_WORDS,
  MyHostShell,
} from "./my-host.wb.demo"

export default function MySettingsScreen() {
  const [signedIn, setSignedIn] = useState(true)
  const [handle, setHandle] = useState(ME_PROFILE.handle)
  const [savedHandle, setSavedHandle] = useState(ME_PROFILE.handle)
  const [visibility, setVisibility] = useState<PageVisibilityValue>("internal")
  const [telegramLinked, setTelegramLinked] = useState(ME_ACCOUNT.telegramLinked)
  const [eventNotices, setEventNotices] = useState(
    ME_ACCOUNT.eventNotifications
  )

  const cleanHandle = handle.trim().toLowerCase()
  let handleError: string | null = null
  if (cleanHandle.length === 0) {
    handleError = "Handle cannot be empty."
  } else if (cleanHandle.length < 3 || cleanHandle.length > 50) {
    handleError = "Handle must be 3–50 characters."
  } else if (!SLUG_PATTERN.test(cleanHandle)) {
    handleError = "Use lowercase letters, digits, and single hyphens."
  } else if (MY_RESERVED_WORDS.includes(cleanHandle)) {
    handleError = `"${cleanHandle}" is reserved.`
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
              <BreadcrumbPage>Profile Settings</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <Page
          title="Profile Settings"
          description={`${ME_PROFILE.name} · ${ME_ACCOUNT.email}`}
          actions={
            <PageAction
              icon={ArrowLeftIcon}
              variant="secondary"
              href="?c=my-u-aigerb"
            >
              Back to Profile
            </PageAction>
          }
        >
          <SettingsSection title="Profile">
            <ItemGroup>
              <Item variant="muted">
                <ItemContent>
                  <ItemTitle>Handle</ItemTitle>
                  <ItemDescription className="line-clamp-none">
                    Your Profile address at my.nuspace.kz/u/{cleanHandle || "…"}
                  </ItemDescription>

                  <Input
                    value={handle}
                    aria-label="Profile handle"
                    aria-invalid={Boolean(handleError)}
                    className="mt-2 max-w-60 bg-background"
                    onChange={(event) =>
                      setHandle(event.target.value.toLowerCase())
                    }
                  />

                  {handleError ? (
                    <p className="mt-1.5 text-xs text-destructive">
                      {handleError}
                    </p>
                  ) : null}
                </ItemContent>
                <ItemActions className="ml-auto">
                  <Button
                    size="sm"
                    disabled={Boolean(handleError) || cleanHandle === savedHandle}
                    onClick={() => setSavedHandle(cleanHandle)}
                  >
                    <CheckIcon aria-hidden />
                    Save
                  </Button>
                </ItemActions>
              </Item>

              <Item variant="muted">
                <ItemContent>
                  <ItemTitle id="profile-visibility-label">
                    Visibility
                  </ItemTitle>
                  <ItemDescription className="line-clamp-none">
                    {visibility === "private"
                      ? `Hidden from People and returns 404 at /u/${savedHandle}.`
                      : visibility === "internal"
                        ? "Visible to signed-in NU members."
                        : "Visible to everyone."}
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="ml-auto">
                  <VisibilityPicker
                    value={visibility}
                    onValueChange={setVisibility}
                    idPrefix="profile-visibility-label"
                  />
                </ItemActions>
              </Item>
            </ItemGroup>
          </SettingsSection>

          <SettingsSection title="Notifications">
            <ItemGroup>
              <Item variant="muted">
                <ItemContent>
                  <ItemTitle>Telegram</ItemTitle>
                  <ItemDescription className="line-clamp-none">
                    {telegramLinked
                      ? `Connected as ${ME_ACCOUNT.telegramHandle}.`
                      : "Connect Telegram to receive bot notifications."}
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="ml-auto">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setTelegramLinked((prev) => !prev)}
                  >
                    {telegramLinked ? "Disconnect" : "Connect Telegram"}
                  </Button>
                </ItemActions>
              </Item>

              <Item variant="muted">
                <ItemContent>
                  <ItemTitle id="settings-event-notices">
                    Event notifications
                  </ItemTitle>
                  <ItemDescription className="line-clamp-none">
                    {telegramLinked
                      ? "Notify when an event you attend is cancelled or moved."
                      : "Connect Telegram above to enable event notifications."}
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="ml-auto">
                  <Switch
                    aria-labelledby="settings-event-notices"
                    checked={telegramLinked ? eventNotices : false}
                    disabled={!telegramLinked}
                    onCheckedChange={setEventNotices}
                  />
                </ItemActions>
              </Item>
            </ItemGroup>
          </SettingsSection>
        </Page>
      </MyHostShell>

      <SignedInToggle signedIn={signedIn} onToggle={setSignedIn} />
    </>
  )
}
