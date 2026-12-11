import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import {
  ArrowLeftIcon,
  CalendarPlusIcon,
  CheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  MapPinIcon,
  PencilIcon,
  Share2Icon,
  Trash2Icon,
  UserIcon,
  UsersIcon,
} from "lucide-react"

import type { Event } from "@/lib/events"
import {
  eventActions,
  eventGoogleCalendarUrl,
  eventPolicyLabel,
  formatEventDateRange,
  formatEventDay,
  formatEventTime,
  getEventTiming,
} from "@/lib/events"
import { selectMedia } from "@/lib/media/functions"
import { cn } from "@/lib/utils"
import { ExternalLink } from "@/components/shared/external-link"
import { Markdown } from "@/components/shared/markdown/renderer"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { QueryError } from "@/components/shared/query/boundary"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { BOARD_CORK, BOARD_FRAME, PAPER_GRAIN } from "./board-style"
import { EventMediaCarousel } from "./event-media-carousel"
import { DrawnPoster } from "./poster"

/**
 * The frame and cork shared by every state of the dialog.
 *
 * Full-bleed on a phone, a framed board from `sm` up, with the sheet scrolling
 * inside it so the back button at the top and the actions at the foot stay put.
 */
function BoardDialog({
  onClose,
  labelledBy,
  children,
}: {
  onClose: () => void
  labelledBy?: string
  children: ReactNode
}) {
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent
        aria-labelledby={labelledBy}
        showCloseButton={false}
        style={BOARD_FRAME}
        className="top-0 left-0 flex h-dvh max-h-none w-full max-w-none translate-0 flex-col gap-0 overflow-hidden rounded-none bg-transparent p-1.5 text-body shadow-2xl ring-1 ring-black/50 sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:max-w-3xl sm:-translate-1/2 sm:rounded-2xl sm:p-3"
      >
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-none sm:rounded-lg">
          <div aria-hidden className="absolute inset-0" style={BOARD_CORK} />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 shadow-[inset_0_3px_12px_rgb(0_0_0/0.6),inset_0_0_0_1px_rgb(0_0_0/0.3)]"
          />
          {children}
        </div>
      </DialogContent>
    </Dialog>
  )
}

const BAR_BUTTON =
  "text-board-bar-foreground hover:bg-white/15 hover:text-board-bar-foreground focus-visible:ring-2 focus-visible:ring-board-bar-foreground aria-expanded:bg-white/15"

function BackToBoard({ onClose }: { onClose: () => void }) {
  return (
    <Button
      variant="ghost"
      className={cn("-ml-1 h-11 sm:h-10", BAR_BUTTON)}
      onClick={onClose}
    >
      <ArrowLeftIcon aria-hidden />
      Board
    </Button>
  )
}

/** The pin holding the sheet up. */
function SheetPin() {
  return (
    <span
      aria-hidden
      className="absolute -top-2 left-1/2 -ml-2 size-4 rounded-full"
      style={{
        backgroundColor: "var(--board-pin)",
        backgroundImage:
          "radial-gradient(circle at 32% 28%, rgb(255 255 255 / 0.8), transparent 45%)",
        boxShadow:
          "0 3px 3px rgb(0 0 0 / 0.45), inset -1px -2px 2px rgb(0 0 0 / 0.35)",
      }}
    />
  )
}

/** The event's address, with the query and fragment a filtered board adds left off. */
function canonicalUrl() {
  const url = new URL(window.location.href)
  url.search = ""
  url.hash = ""
  return url.toString()
}

export interface EventDialogProps {
  event: Event
  now: number
  onClose: () => void
  /** Marks or unmarks attendance. The caller sends a signed-out visitor to sign in. */
  onToggleGoing: () => void
  isTogglingGoing: boolean
  onEdit: () => void
  onDelete: () => void
  deleteError?: string | null
  /**
   * Rendered inside the dialog's tree. A second dialog opened from here
   * (edit, delete) has to be its child: as a sibling, a press on it counts as
   * a press outside this one and closes it.
   */
  children?: ReactNode
}

/**
 * An event's detail, as a sheet of paper pinned to the same cork board it was
 * opened from. Presentational: the route owns the data and the mutations.
 */
export function EventDialog({
  event,
  now,
  onClose,
  onToggleGoing,
  isTogglingGoing,
  onEdit,
  onDelete,
  deleteError,
  children,
}: EventDialogProps) {
  const [copied, setCopied] = useState(false)
  const copiedTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(copiedTimer.current), [])

  const timing = getEventTiming(
    event.start_datetime,
    event.end_datetime,
    now,
    event.type
  )
  const actions = eventActions(event, timing)
  const isRecruitment = event.type === "recruitment"
  const canEdit = event.permissions?.can_edit ?? false
  const canDelete = event.permissions?.can_delete ?? false

  const posters = (event.media ?? [])
    .filter((media) => media.media_format === "carousel")
    .map((media) => media.url)
  const flyer = selectMedia(event.media, "carousel")

  const organiserName = [event.creator.name, event.creator.surname]
    .filter(Boolean)
    .join(" ")
  const organiserHandle = event.creator.handle

  const copyLink = () => {
    navigator.clipboard
      .writeText(canonicalUrl())
      .then(() => {
        setCopied(true)
        window.clearTimeout(copiedTimer.current)
        copiedTimer.current = window.setTimeout(() => {
          setCopied(false)
        }, 1600)
      })
      // Clipboard access can be refused; the address is written on the sheet
      // either way.
      .catch(() => undefined)
  }

  const timingLabel =
    timing.kind === "upcoming"
      ? `${timing.label} ${timing.detail}`
      : `${timing.label} · ${timing.detail}`

  const timingBadgeClass =
    timing.kind === "ongoing"
      ? "border-board-live/40 bg-board-live/10 text-board-live"
      : timing.kind === "finished"
        ? "border-board-rule bg-board-placeholder/70 text-board-ink-subtle"
        : "border-primary/35 bg-primary/10 text-primary"

  return (
    <BoardDialog onClose={onClose} labelledBy="event-title">
      <div className="relative flex items-center gap-2 border-b border-black/25 bg-board-bar p-2 sm:px-3">
        <BackToBoard onClose={onClose} />
        <Button
          variant="ghost"
          aria-label={copied ? "Link copied" : "Copy event link"}
          onClick={copyLink}
          className={cn("ml-auto size-11 sm:size-10", BAR_BUTTON)}
        >
          {copied ? <CheckIcon aria-hidden /> : <Share2Icon aria-hidden />}
        </Button>
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto px-2 pt-4 pb-5 sm:px-7">
        <article className="board-sheet relative mx-auto max-w-2xl bg-board-paper px-4 py-5 text-board-ink shadow-[0_1px_1px_rgb(0_0_0/0.35),0_18px_28px_-10px_rgb(0_0_0/0.7)] sm:rotate-[-0.4deg] sm:p-6">
          <SheetPin />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.14] mix-blend-multiply"
            style={{ backgroundImage: PAPER_GRAIN }}
          />

          <div className="relative flex flex-col gap-4 sm:flex-row sm:gap-5">
            <div className="mx-auto w-40 shrink-0 sm:mx-0 sm:w-44">
              {posters.length > 1 ? (
                <EventMediaCarousel
                  images={posters}
                  alt={`Poster for ${event.name}`}
                />
              ) : (
                <div className="relative aspect-3/4 overflow-hidden bg-board-placeholder shadow-[0_1px_2px_rgb(0_0_0/0.3)] ring-1 ring-board-ink/10">
                  {flyer ? (
                    <ResilientImage
                      src={flyer.url}
                      alt={`Poster for ${event.name}`}
                      containerClassName="absolute inset-0 size-full"
                      fallback={<DrawnPoster event={event} />}
                    />
                  ) : (
                    <div className="absolute inset-0">
                      <DrawnPoster event={event} />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-2">
              <p className="text-caption font-semibold tracking-[0.14em] text-board-ink-subtle uppercase">
                {event.type}
              </p>
              <DialogTitle
                id="event-title"
                className="font-serif text-display text-balance"
              >
                {event.name}
              </DialogTitle>

              <ul className="space-y-1.5 pt-1 text-body">
                <li className="flex items-start gap-2">
                  <ClockIcon
                    className="mt-0.5 size-4 shrink-0 text-board-ink-subtle"
                    aria-hidden
                  />
                  <span>
                    {isRecruitment
                      ? `Apply by ${formatEventDay(event.end_datetime)}, ${formatEventTime(event.end_datetime)}`
                      : formatEventDateRange(
                          event.start_datetime,
                          event.end_datetime,
                          now
                        )}{" "}
                    <span className="text-meta text-board-ink-subtle">
                      (Almaty)
                    </span>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <MapPinIcon
                    className="mt-0.5 size-4 shrink-0 text-board-ink-subtle"
                    aria-hidden
                  />
                  <span>{event.place}</span>
                </li>
                {organiserName && (
                  <li className="flex items-start gap-2">
                    <UserIcon
                      className="mt-0.5 size-4 shrink-0 text-board-ink-subtle"
                      aria-hidden
                    />
                    <span>
                      Hosted by{" "}
                      {organiserHandle ? (
                        <Link
                          to="/my/u/$handle"
                          params={{ handle: organiserHandle }}
                          className="font-medium text-primary underline-offset-3 hover:underline focus-visible:ring-2 focus-visible:ring-board-ink focus-visible:outline-none"
                        >
                          {organiserName}
                        </Link>
                      ) : (
                        organiserName
                      )}
                    </span>
                  </li>
                )}
                {!isRecruitment && (
                  <li className="flex items-start gap-2">
                    <UsersIcon
                      className="mt-0.5 size-4 shrink-0 text-board-ink-subtle"
                      aria-hidden
                    />
                    <span className="tabular-nums">
                      {event.attendees_count} going
                    </span>
                  </li>
                )}
              </ul>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span
                  className={cn(
                    "inline-flex items-center rounded-tile border px-2 py-0.5 text-caption font-semibold",
                    timingBadgeClass
                  )}
                >
                  {timingLabel}
                </span>
                <span className="inline-flex items-center rounded-tile border border-board-rule-strong/50 bg-board-note px-2 py-0.5 text-caption font-medium text-board-ink-muted">
                  {eventPolicyLabel(event.policy)}
                </span>
                {event.tag !== "regular" && (
                  <span className="inline-flex items-center rounded-tile border border-board-rule-strong/50 bg-board-paper px-2 py-0.5 text-caption font-medium text-board-ink-muted capitalize">
                    {event.tag}
                  </span>
                )}
              </div>
            </div>
          </div>

          {event.description && (
            <div className="relative mt-5 space-y-2 border-t border-dashed border-board-rule pt-4">
              <h2 className="font-serif text-title">About this event</h2>
              <Markdown className="text-board-ink-muted">
                {event.description}
              </Markdown>
            </div>
          )}

          <p className="relative mt-5 border-t border-dashed border-board-rule pt-3 text-caption break-all text-board-ink-subtle">
            {window.location.host}
            {window.location.pathname}
          </p>
        </article>
      </div>

      {(actions.attend ||
        actions.registerAt ||
        actions.calendar ||
        canEdit ||
        canDelete ||
        deleteError) && (
        <div className="board-sheet relative border-t border-black/25 bg-board-bar px-2 py-3 sm:px-3">
          {deleteError && (
            <p
              role="alert"
              className="mb-2 rounded-control bg-board-paper px-2.5 py-1.5 text-body text-destructive"
            >
              {deleteError}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {actions.attend && (
              <Button
                disabled={isTogglingGoing}
                aria-pressed={event.is_going}
                title={event.is_going ? "Mark as not going" : undefined}
                onClick={onToggleGoing}
                className={cn(
                  "h-11 w-full sm:w-auto",
                  event.is_going &&
                    "bg-success text-success-foreground hover:bg-success/90"
                )}
              >
                {event.is_going && <CheckIcon aria-hidden />}
                {event.is_going ? "Going" : "I’m going"}
              </Button>
            )}
            {actions.registerAt && (
              <Button
                nativeButton={false}
                variant="secondary"
                className="h-11 w-full sm:w-auto"
                render={
                  <ExternalLink href={actions.registerAt} hideIcon>
                    <ExternalLinkIcon aria-hidden />
                    Register
                  </ExternalLink>
                }
              />
            )}
            {actions.calendar && (
              <Button
                nativeButton={false}
                variant="secondary"
                className="h-11 w-full sm:w-auto"
                render={
                  <ExternalLink href={eventGoogleCalendarUrl(event)} hideIcon>
                    <CalendarPlusIcon aria-hidden />
                    Add to calendar
                  </ExternalLink>
                }
              />
            )}
            {canEdit && (
              <Button
                variant="secondary"
                className="h-11 w-full sm:w-auto"
                onClick={onEdit}
              >
                <PencilIcon aria-hidden />
                Edit
              </Button>
            )}
            {canDelete && (
              <Button
                variant="destructive"
                className="h-11 w-full sm:w-auto"
                onClick={onDelete}
              >
                <Trash2Icon aria-hidden />
                Delete
              </Button>
            )}
          </div>
        </div>
      )}

      {children}
    </BoardDialog>
  )
}

/** What the dialog says when the event does not exist (404). */
export function EventUnavailableDialog({ onClose }: { onClose: () => void }) {
  return (
    <BoardDialog onClose={onClose} labelledBy="event-unavailable">
      <div className="relative flex items-center gap-2 border-b border-black/25 bg-board-bar p-2 sm:px-3">
        <BackToBoard onClose={onClose} />
      </div>
      <div className="relative px-2 pt-4 pb-8 sm:px-7">
        <article className="board-sheet relative mx-auto max-w-md bg-board-paper px-4 py-6 text-board-ink shadow-[0_1px_1px_rgb(0_0_0/0.35),0_18px_28px_-10px_rgb(0_0_0/0.7)] sm:px-6">
          <SheetPin />
          <DialogTitle
            id="event-unavailable"
            className="font-serif text-headline"
          >
            This event isn’t available
          </DialogTitle>
          <p className="mt-2 text-board-ink-muted">
            It may have been removed, or the link is wrong. Go back to the board
            to see current events.
          </p>
        </article>
      </div>
    </BoardDialog>
  )
}

/** What the dialog says when loading the event failed for a network or server reason. */
export function EventErrorDialog({
  error,
  onRetry,
  onClose,
}: {
  error: unknown
  onRetry: () => void
  onClose: () => void
}) {
  return (
    <BoardDialog onClose={onClose} labelledBy="event-load-error">
      <div className="relative flex items-center gap-2 border-b border-black/25 bg-board-bar p-2 sm:px-3">
        <BackToBoard onClose={onClose} />
      </div>
      <div className="relative px-2 pt-4 pb-8 sm:px-7">
        <article className="board-sheet relative mx-auto max-w-md bg-board-paper px-4 py-6 text-board-ink shadow-[0_1px_1px_rgb(0_0_0/0.35),0_18px_28px_-10px_rgb(0_0_0/0.7)] sm:px-6">
          <SheetPin />
          <DialogTitle id="event-load-error" className="sr-only">
            Couldn’t load event
          </DialogTitle>
          <QueryError
            title="Couldn’t load event"
            error={error}
            onRetry={onRetry}
            className="border-0 bg-transparent px-0 py-2"
          />
        </article>
      </div>
    </BoardDialog>
  )
}
