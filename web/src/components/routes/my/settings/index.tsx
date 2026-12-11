import { useState } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeftIcon, Loader2Icon } from "lucide-react"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import { EventNotificationsItem } from "@/components/routes/my/settings/event-notifications"
import { FormActions } from "@/components/shared/form/form-actions"
import { FormField } from "@/components/shared/form/form-field"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { VisibilityPicker } from "@/components/shared/pages/visibility-picker"
import { SettingsSection } from "@/components/shared/settings/settings-section"
import { TelegramLink } from "@/components/shared/telegram/telegram-link"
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
import { Skeleton } from "@/components/ui/skeleton"
import { useCurrentUser, useSession } from "@/hooks/use-session"
import type { PageVisibilityValue } from "@/lib/pages/types"
import {
  PROFILE_VISIBILITY_COPY,
  handleSchema,
  myProfileQueryOptions,
  profileAddress,
  useUpdateProfileSettings,
  type ProfileSettings,
} from "@/lib/profiles"

function ProfileSettingsBody({ settings }: { settings: ProfileSettings }) {
  const me = useCurrentUser()
  const session = useSession()
  const navigate = useNavigate()
  const updateProfile = useUpdateProfileSettings()
  const isTelegramLinked = session?.tg_id != null

  const [handle, setHandle] = useState(settings.handle)
  const [savedHandle, setSavedHandle] = useState(settings.handle)
  const [handleServerError, setHandleServerError] = useState<string | null>(
    null
  )
  const [visibility, setVisibility] = useState<PageVisibilityValue>(
    settings.visibility
  )
  const [savedVisibility, setSavedVisibility] = useState<PageVisibilityValue>(
    settings.visibility
  )

  const cleanHandle = handle.trim().toLowerCase()
  const parsedHandle = handleSchema().safeParse(cleanHandle)
  const handleError = parsedHandle.success
    ? handleServerError
    : cleanHandle.length === 0
      ? "Handle cannot be empty."
      : (parsedHandle.error.issues[0]?.message ?? "That handle can't be used.")

  const handleChanged = cleanHandle !== savedHandle
  const isDirty = handleChanged || visibility !== savedVisibility

  const save = async () => {
    if (!parsedHandle.success || !isDirty) return
    setHandleServerError(null)
    try {
      const next = await updateProfile.mutateAsync({
        ...(handleChanged ? { handle: parsedHandle.data } : {}),
        ...(visibility !== savedVisibility ? { visibility } : {}),
      })
      setSavedHandle(next.handle)
      setHandle(next.handle)
      setSavedVisibility(visibility)
      toast.success("Changes saved.")
      if (handleChanged) {
        void navigate({
          to: "/my/u/$handle",
          params: { handle: next.handle },
        })
      }
    } catch (error) {
      const message = apiErrorMessage(
        error,
        "Could not save changes. Try again."
      )
      if (handleChanged) setHandleServerError(message)
      else toast.error(message)
    }
  }

  return (
    <>
      <Breadcrumb className="mb-3">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink
              render={
                <Link to="/my/u/$handle" params={{ handle: savedHandle }} />
              }
            >
              Profile
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Profile settings</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <Page
        title="Profile settings"
        description={`${me.name} · ${me.email}`}
        actions={
          <PageAction
            icon={ArrowLeftIcon}
            variant="secondary"
            to="/my/u/$handle"
            params={{ handle: savedHandle }}
          >
            Back to profile
          </PageAction>
        }
      >
        <SettingsSection title="Profile">
          <form
            className="space-y-5 rounded-panel border bg-card p-4"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <FormField
              label="Handle"
              htmlFor="profile-handle"
              helper={`Your Profile address: ${profileAddress(cleanHandle || "...", window.location.hostname)}`}
              error={handleError}
            >
              <Input
                id="profile-handle"
                value={handle}
                aria-invalid={Boolean(handleError)}
                autoComplete="off"
                spellCheck={false}
                className="max-w-60"
                onChange={(event) => {
                  setHandle(event.target.value.toLowerCase())
                  setHandleServerError(null)
                }}
              />
            </FormField>

            <FormField
              label="Visibility"
              htmlFor="profile-visibility"
              helper={
                visibility === "private"
                  ? `Hidden from People and returns 404 at /u/${savedHandle}.`
                  : PROFILE_VISIBILITY_COPY[visibility]
              }
            >
              <VisibilityPicker
                value={visibility}
                onValueChange={setVisibility}
                disabled={updateProfile.isPending}
                idPrefix="profile-visibility"
              />
            </FormField>

            <FormActions>
              <Button
                type="submit"
                disabled={
                  !isDirty || Boolean(handleError) || updateProfile.isPending
                }
              >
                {updateProfile.isPending ? (
                  <Loader2Icon className="animate-spin" aria-hidden />
                ) : null}
                Save changes
              </Button>
            </FormActions>
          </form>
        </SettingsSection>

        <SettingsSection title="Notifications">
          <ItemGroup>
            <Item variant="muted">
              <ItemContent>
                <ItemTitle>Telegram</ItemTitle>
                <ItemDescription className="line-clamp-none">
                  Connect Telegram to receive bot notifications.
                </ItemDescription>
              </ItemContent>
              <ItemActions className="ml-auto">
                <TelegramLink sub={me.sub} isLinked={isTelegramLinked} />
              </ItemActions>
            </Item>

            <EventNotificationsItem isTelegramLinked={isTelegramLinked} />
          </ItemGroup>
        </SettingsSection>
      </Page>
    </>
  )
}

export function ProfileSettingsScreen() {
  const settingsQuery = useQuery(myProfileQueryOptions())

  if (settingsQuery.isPending) {
    return (
      <Page title="Profile settings">
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-panel" />
          <Skeleton className="h-24 w-full rounded-panel" />
        </div>
      </Page>
    )
  }

  if (settingsQuery.isError || !settingsQuery.data) {
    return (
      <Page title="Profile settings">
        <p className="text-body text-destructive">
          Could not load your profile settings. Try refreshing the page.
        </p>
      </Page>
    )
  }

  return (
    <ProfileSettingsBody
      key={settingsQuery.data.handle}
      settings={settingsQuery.data}
    />
  )
}
