import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import {
  BookmarkIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  LockIcon,
} from "lucide-react"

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

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters =
    words.length > 1
      ? `${words[0].charAt(0)}${words[1].charAt(0)}`
      : name.trim().slice(0, 2)
  return letters.toUpperCase()
}

/**
 * Full-width Page row: vote column, 16:9 thumbnail (initials when there is no
 * image), title, one-line description, meta line, bookmark toggle and inline
 * actions. The whole row is the link target.
 */
export function ExternalPageCard({
  page,
  showVisibility = false,
  showOwner = false,
  interactive = true,
  showEngagement = interactive,
  headingAs = "h2",
  actions,
}: {
  page: ExternalPageCardItem
  showVisibility?: boolean
  showOwner?: boolean
  interactive?: boolean
  showEngagement?: boolean
  headingAs?: "h2" | "h3"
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
  const showAuthor =
    showOwner && ownerFullName.length > 0 && ownerFullName !== page.name.trim()
  const showMembersOnly = showVisibility && page.visibility === "internal"
  const updatedLabel = page.updated_at
    ? formatCampusDate(page.updated_at)
    : null
  const Heading = headingAs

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

  const upvoteLabel = session
    ? myVote === 1
      ? `Remove upvote from ${page.name}`
      : `Upvote ${page.name}`
    : `Sign in to upvote ${page.name}`

  const downvoteLabel = session
    ? myVote === -1
      ? `Remove downvote from ${page.name}`
      : `Downvote ${page.name}`
    : `Sign in to downvote ${page.name}`

  return (
    <div className="relative flex min-w-0 flex-col gap-2.5 overflow-hidden rounded-panel border bg-card p-3 focus-within:ring-2 focus-within:ring-ring/50 hover:bg-accent/40 sm:flex-row sm:items-start sm:gap-4">
      {showEngagement ? (
        <fieldset
          className="relative z-10 m-0 hidden w-10 shrink-0 flex-col items-center self-center border-0 p-0 sm:flex"
          aria-label="Votes"
        >
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={upvoteLabel}
            aria-pressed={myVote === 1}
            title={session ? "Upvote" : "Sign in to vote"}
            className={cn(
              "text-muted-foreground",
              myVote === 1 && "text-primary"
            )}
            onClick={() => handleVote(1)}
          >
            <ChevronUpIcon aria-hidden />
          </Button>
          <span
            className={cn(
              "text-title tabular-nums",
              myVote !== 0 && "text-primary"
            )}
          >
            {voteScore}
          </span>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={downvoteLabel}
            aria-pressed={myVote === -1}
            title={session ? "Downvote" : "Sign in to vote"}
            className={cn(
              "text-muted-foreground",
              myVote === -1 && "text-primary"
            )}
            onClick={() => handleVote(-1)}
          >
            <ChevronDownIcon aria-hidden />
          </Button>
        </fieldset>
      ) : null}

      <div className="flex min-w-0 flex-1 items-start gap-3 sm:flex-row-reverse sm:gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1 overflow-hidden">
          <div className="flex min-h-5 min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-meta text-muted-foreground sm:h-5 sm:flex-nowrap">
            {showAuthor ? (
              ownerHandle ? (
                <Link
                  to="/my/u/$handle"
                  params={{ handle: ownerHandle }}
                  className="relative z-10 max-w-44 min-w-0 truncate rounded-tile hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {ownerFullName}
                </Link>
              ) : (
                <span className="max-w-44 min-w-0 truncate">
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
                className="min-w-0 truncate tabular-nums"
              >
                {updatedLabel}
              </time>
            ) : null}
            {showMembersOnly ? (
              <Badge variant="outline" className="shrink-0">
                <LockIcon aria-hidden className="size-3" />
                {visibilityLabel("internal")}
              </Badge>
            ) : null}
          </div>

          <Heading className="min-w-0 truncate text-title sm:h-6">
            {interactive ? (
              <Link
                to="/my/p/$slug"
                params={{ slug: page.slug }}
                className="after:absolute after:inset-0 after:rounded-panel focus-visible:outline-none"
              >
                {page.name}
              </Link>
            ) : (
              page.name
            )}
          </Heading>

          {page.description ? (
            <p className="line-clamp-2 text-body text-muted-foreground sm:min-h-10">
              {page.description}
            </p>
          ) : (
            <p
              aria-hidden
              className="hidden text-body text-muted-foreground sm:block sm:min-h-10"
            />
          )}
        </div>

        <div className="aspect-video w-20 shrink-0 overflow-hidden rounded-tile bg-muted sm:w-28 sm:self-center">
          <ResilientImage
            src={bannerUrl}
            alt={`${page.name} thumbnail`}
            containerClassName="size-full"
            fallback={
              <span
                aria-hidden
                className="grid size-full place-items-center bg-muted text-title text-muted-foreground"
              >
                {initialsOf(page.name)}
              </span>
            }
          />
        </div>
      </div>

      {showEngagement || actions ? (
        <div className="relative z-10 flex items-center justify-between gap-2 border-t border-border pt-2 sm:shrink-0 sm:items-start sm:justify-end sm:gap-1 sm:border-t-0 sm:pt-0">
          {showEngagement ? (
            <fieldset
              className="m-0 inline-flex items-center gap-0.5 rounded-control border border-border bg-muted/40 p-0.5 sm:hidden"
              aria-label="Votes"
            >
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={upvoteLabel}
                aria-pressed={myVote === 1}
                title={session ? "Upvote" : "Sign in to vote"}
                className={cn(
                  "size-8 text-muted-foreground",
                  myVote === 1 && "text-primary"
                )}
                onClick={() => handleVote(1)}
              >
                <ChevronUpIcon aria-hidden />
              </Button>
              <span
                className={cn(
                  "min-w-6 text-center text-body font-medium tabular-nums",
                  myVote !== 0 && "text-primary"
                )}
              >
                {voteScore}
              </span>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={downvoteLabel}
                aria-pressed={myVote === -1}
                title={session ? "Downvote" : "Sign in to vote"}
                className={cn(
                  "size-8 text-muted-foreground",
                  myVote === -1 && "text-primary"
                )}
                onClick={() => handleVote(-1)}
              >
                <ChevronDownIcon aria-hidden />
              </Button>
            </fieldset>
          ) : (
            <span className="sm:hidden" />
          )}

          <div className="flex shrink-0 items-center gap-1">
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
                  session ? (isSaved ? "Saved" : "Save") : "Sign in to save"
                }
                className={cn(
                  "size-9 sm:size-8",
                  "text-muted-foreground",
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
        </div>
      ) : null}
    </div>
  )
}
