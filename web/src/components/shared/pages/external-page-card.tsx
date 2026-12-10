import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { ArrowBigDownIcon, ArrowBigUpIcon, BookmarkIcon } from "lucide-react"

import { useSession } from "@/hooks/use-session"
import { selectMedia, type Media } from "@/lib/media"
import {
  useToggleSavePage,
  useVotePage,
  type PageVisibilityValue,
  type PageVoteValue,
} from "@/lib/pages"
import { beginLogin } from "@/lib/user"
import { cn, formatCampusDate } from "@/lib/utils"
import { ResilientImage } from "@/components/shared/media/resilient-image"
import { visibilityLabel } from "@/components/shared/pages/visibilities"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

export interface ExternalPageCardItem {
  slug: string
  name: string
  description?: string | null
  visibility?: PageVisibilityValue
  media?: readonly Media[]
  banner?: string | null
  updated_at?: string
  owner_user?: {
    name: string
    surname: string
    handle?: string | null
  } | null
  vote_score?: number
  my_vote?: PageVoteValue
  is_saved?: boolean
}

/**
 * Full-width compact Page row with an external left vote rail, smaller 16:9
 * thumbnail, top metadata bar (author link, updated date, optional visibility),
 * title, fixed-height 2-line description, bookmark toggle, and inline actions.
 */
export function ExternalPageCard({
  page,
  showVisibility = false,
  showOwner = false,
  interactive = true,
  showEngagement = interactive,
  actions,
}: {
  page: ExternalPageCardItem
  showVisibility?: boolean
  showOwner?: boolean
  interactive?: boolean
  showEngagement?: boolean
  actions?: ReactNode
}) {
  const session = useSession()
  const voteMutation = useVotePage()
  const saveMutation = useToggleSavePage()

  const bannerUrl =
    page.banner ?? selectMedia(page.media ?? [], "banner")?.url ?? null
  const voteScore = page.vote_score ?? 0
  const myVote: PageVoteValue = page.my_vote ?? 0
  const isSaved = page.is_saved ?? false
  const ownerFullName = page.owner_user
    ? `${page.owner_user.name} ${page.owner_user.surname}`.trim()
    : ""
  const ownerHandle = page.owner_user?.handle ?? null
  const showAuthor = showOwner && ownerFullName.length > 0
  const updatedLabel = page.updated_at
    ? `Updated ${formatCampusDate(page.updated_at)}`
    : null

  const handleVote = (target: -1 | 1) => {
    if (!session) {
      beginLogin()
      return
    }
    const nextValue: PageVoteValue = myVote === target ? 0 : target
    voteMutation.mutate({ slug: page.slug, value: nextValue })
  }

  const handleToggleSave = () => {
    if (!session) {
      beginLogin()
      return
    }
    saveMutation.mutate({ slug: page.slug, saved: !isSaved })
  }

  return (
    <div className="flex items-center gap-2 sm:gap-2.5">
      {showEngagement ? (
        <div
          className="flex w-9 shrink-0 flex-col items-center gap-0.5"
          aria-label="Votes"
        >
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={
              session
                ? myVote === 1
                  ? `Remove upvote from ${page.name}`
                  : `Upvote ${page.name}`
                : `Sign in to upvote ${page.name}`
            }
            aria-pressed={myVote === 1}
            title={session ? "Upvote" : "Sign in to vote"}
            className={cn(
              "text-muted-foreground hover:text-primary",
              myVote === 1 && "text-primary"
            )}
            onClick={() => handleVote(1)}
          >
            <ArrowBigUpIcon
              aria-hidden
              className={cn(myVote === 1 && "fill-current")}
            />
          </Button>
          <span
            className={cn(
              "min-w-5 text-center text-xs font-semibold tabular-nums",
              myVote === 1 && "text-primary",
              myVote === -1 && "text-destructive",
              myVote === 0 && "text-foreground/80"
            )}
          >
            {voteScore}
          </span>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={
              session
                ? myVote === -1
                  ? `Remove downvote from ${page.name}`
                  : `Downvote ${page.name}`
                : `Sign in to downvote ${page.name}`
            }
            aria-pressed={myVote === -1}
            title={session ? "Downvote" : "Sign in to vote"}
            className={cn(
              "text-muted-foreground hover:text-destructive",
              myVote === -1 && "text-destructive"
            )}
            onClick={() => handleVote(-1)}
          >
            <ArrowBigDownIcon
              aria-hidden
              className={cn(myVote === -1 && "fill-current")}
            />
          </Button>
        </div>
      ) : null}

      <Card className="relative min-w-0 flex-1 gap-0 p-3 transition-shadow duration-(--duration-fast) focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
        <div className="flex items-start gap-3">
          <div className="aspect-video w-24 shrink-0 self-center overflow-hidden rounded-md border border-border/60 bg-page/10 sm:w-28">
            <ResilientImage
              src={bannerUrl}
              alt={`${page.name} thumbnail`}
              containerClassName="size-full"
              fallback={
                <span className="block size-full bg-page/10" aria-hidden />
              }
            />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex h-5 min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              {showAuthor ? (
                ownerHandle ? (
                  <Link
                    to="/my/u/$handle"
                    params={{ handle: ownerHandle }}
                    className="relative z-10 max-w-44 truncate rounded-xs font-medium text-foreground/85 underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {ownerFullName}
                  </Link>
                ) : (
                  <span className="max-w-44 truncate font-medium text-foreground/85">
                    {ownerFullName}
                  </span>
                )
              ) : null}
              {showAuthor && updatedLabel ? (
                <span aria-hidden className="shrink-0">
                  ·
                </span>
              ) : null}
              {updatedLabel ? (
                <time
                  dateTime={page.updated_at}
                  className="shrink-0 truncate tabular-nums"
                >
                  {updatedLabel}
                </time>
              ) : null}
              {showVisibility && page.visibility ? (
                <Badge
                  variant="outline"
                  className="h-4.5 shrink-0 px-1.5 text-[11px] leading-none"
                >
                  {visibilityLabel(page.visibility)}
                </Badge>
              ) : null}
            </div>

            <h3 className="h-6 min-w-0 truncate text-base/6 font-semibold tracking-tight">
              {interactive ? (
                <Link
                  to="/my/p/$slug"
                  params={{ slug: page.slug }}
                  target="_blank"
                  rel="noreferrer"
                  className="after:absolute after:inset-0 focus-visible:outline-none"
                >
                  {page.name}
                </Link>
              ) : (
                page.name
              )}
            </h3>

            <p className="line-clamp-2 h-10 text-sm/5 text-muted-foreground">
              {page.description ?? ""}
            </p>
          </div>

          {showEngagement || actions ? (
            <div className="relative z-10 flex shrink-0 items-start gap-1">
              {showEngagement ? (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={
                    session
                      ? isSaved
                        ? `Remove ${page.name} from saved`
                        : `Save ${page.name}`
                      : `Sign in to save ${page.name}`
                  }
                  aria-pressed={isSaved}
                  title={
                    session
                      ? isSaved
                        ? "Saved"
                        : "Save"
                      : "Sign in to save"
                  }
                  className={cn(
                    "text-muted-foreground hover:text-foreground",
                    isSaved && "text-primary hover:text-primary"
                  )}
                  onClick={handleToggleSave}
                >
                  <BookmarkIcon
                    aria-hidden
                    className={cn("size-4", isSaved && "fill-current")}
                  />
                </Button>
              ) : null}
              {actions}
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  )
}
