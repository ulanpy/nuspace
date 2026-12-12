import { useState } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeftIcon, CheckIcon } from "lucide-react"
import { toast } from "sonner"

import { apiErrorMessage } from "@/api/errors"
import { EventNotificationsItem } from "@/components/routes/my/settings/event-notifications"
import { Page } from "@/components/shared/page"
import { PageAction } from "@/components/shared/page/action"
import { VisibilityPicker } from "@/components/shared/pages/visibility-picker"
import { ProfilePublicationDialog } from "@/components/shared/profile-publication-dialog"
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
  const visibility = settings.visibility
  const [pendingAudience, setPendingAudience] = useState<
    "internal" | "public" | null
  >(null)

  const cleanHandle = handle.trim().toLowerCase()
  const parsedHandle = handleSchema().safeParse(cleanHandle)
  const handleError = parsedHandle.success
    ? handleServerError
    : cleanHandle.length === 0
      ? "Handle cannot be empty."
      : (parsedHandle.error.issues[0]?.message ?? "That handle can't be used.")

  const saveHandle = async () => {
    if (!parsedHandle.success) return
    setHandleServerError(null)
    try {
      const next = await updateProfile.mutateAsync({
        handle: parsedHandle.data,
      })
      setSavedHandle(next.handle)
      setHandle(next.handle)
      toast.success("Handle saved.")
      void navigate({
        to: "/my/u/$handle",
        params: { handle: next.handle },
      })
    } catch (error) {
      setHandleServerError(
        apiErrorMessage(error, "Could not update handle. Try again.")
      )
    }
  }

  const saveVisibility = (next: PageVisibilityValue) => {
    if (next === visibility) return
    if (next !== "private") {
      setPendingAudience(next)
      return
    }
    updateProfile.mutate(
      { visibility: next, publication_version: settings.publication_version },
      {
        onSuccess: () => {
          toast.success("Visibility updated.")
        },
        onError: (error) => {
          toast.error(
            apiErrorMessage(error, "Could not update visibility. Try again.")
          )
        },
      }
    )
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
            <BreadcrumbPage>Profile Settings</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <Page
        title="Profile Settings"
        description={`${me.name} · ${me.email}`}
        actions={
          <PageAction
            icon={ArrowLeftIcon}
            variant="secondary"
            to="/my/u/$handle"
            params={{ handle: savedHandle }}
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
                  Your Profile address at{" "}
                  {profileAddress(
                    cleanHandle || "...",
                    window.location.hostname
                  )}
                </ItemDescription>

                <Input
                  value={handle}
                  aria-label="Profile handle"
                  aria-invalid={Boolean(handleError)}
                  autoComplete="off"
                  spellCheck={false}
                  className="mt-2 max-w-60 bg-background"
                  onChange={(event) => {
                    setHandle(event.target.value.toLowerCase())
                    setHandleServerError(null)
                  }}
                />

                {handleError ? (
                  <p className="mt-1.5 text-xs text-destructive">
                    {handleError}
                  </p>
                ) : null}
              </ItemContent>
              <ItemActions className="ml-auto">
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    Boolean(handleError) ||
                    cleanHandle === savedHandle ||
                    updateProfile.isPending
                  }
                  onClick={() => {
                    void saveHandle()
                  }}
                >
                  <CheckIcon aria-hidden />
                  Save
                </Button>
              </ItemActions>
            </Item>

            <Item variant="muted">
              <ItemContent>
                <ItemTitle id="profile-visibility-label">Visibility</ItemTitle>
                <ItemDescription className="line-clamp-none">
                  {visibility === "private"
                    ? `Hidden from People and returns 404 at /u/${savedHandle}.`
                    : PROFILE_VISIBILITY_COPY[visibility]}
                </ItemDescription>
              </ItemContent>
              <ItemActions className="ml-auto">
                <VisibilityPicker
                  value={visibility}
                  onValueChange={saveVisibility}
                  disabled={updateProfile.isPending}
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
      {pendingAudience ? (
        <ProfilePublicationDialog
          settings={settings}
          audience={pendingAudience}
          onClose={() => setPendingAudience(null)}
        />
      ) : null}
    </>
  )
}

export function ProfileSettingsScreen() {
  const settingsQuery = useQuery(myProfileQueryOptions())

  if (settingsQuery.isPending) {
    return (
      <Page title="Profile Settings">
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </Page>
    )
  }

  if (settingsQuery.isError || !settingsQuery.data) {
    return (
      <Page title="Profile Settings">
        <p className="text-sm text-destructive">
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
