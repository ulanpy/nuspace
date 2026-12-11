import type { ReactNode } from "react"
import type { UseQueryResult } from "@tanstack/react-query"
import { AlertTriangleIcon, RefreshCwIcon, type LucideIcon } from "lucide-react"

import { ApiError } from "@/api/client"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/**
 * One place that renders loading, error and empty states for a query.
 *
 * The old app handled these three ways: a shared QueryBoundary in some places,
 * a bespoke inline animate-pulse skeleton in others, and a bare
 * `<p>Loading messages...</p>` with no retry in the worst ones. Route them all
 * through here so the app behaves consistently when the network does not.
 */
interface QueryBoundaryProps<T> {
  query: UseQueryResult<T>
  children: (data: T) => ReactNode
  /** Shown while loading. Defaults to generic skeleton lines. */
  pending?: ReactNode
  /** Rendered instead of children when the result is empty. */
  empty?: ReactNode
  /** Decides emptiness; defaults to empty arrays. */
  isEmpty?: (data: T) => boolean
  /** Optional specific error title (e.g. "Couldn't load Pages"). */
  errorTitle?: string
}

export function QueryBoundary<T>({
  query,
  children,
  pending,
  empty,
  isEmpty = defaultIsEmpty,
  errorTitle,
}: QueryBoundaryProps<T>) {
  if (query.isPending) {
    return pending ?? <SkeletonLines />
  }

  if (query.isError) {
    return (
      <QueryError
        error={query.error}
        title={errorTitle}
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  }

  if (empty && isEmpty(query.data)) {
    return empty
  }

  return children(query.data)
}

function defaultIsEmpty(data: unknown): boolean {
  return Array.isArray(data) && data.length === 0
}

export function SkeletonLines({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-panel" />
      ))}
    </div>
  )
}

function StateFrame({
  icon: Icon,
  title,
  description,
  action,
  className,
  role,
}: {
  icon?: LucideIcon
  title: string
  description?: string
  action?: ReactNode
  className?: string
  role?: "alert"
}) {
  return (
    <div
      role={role}
      className={cn(
        "flex flex-col items-center gap-4 rounded-panel border bg-card px-6 py-10 text-center",
        className
      )}
    >
      {Icon && (
        <div className="flex size-10 items-center justify-center rounded-control bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden />
        </div>
      )}
      <div className="space-y-1">
        <p className="text-title">{title}</p>
        {description && (
          <p className="max-w-sm text-body text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  )
}

export function QueryError({
  error,
  title = "Couldn't load",
  onRetry,
  className,
}: {
  error: unknown
  title?: string
  onRetry?: () => void
  className?: string
}) {
  return (
    <StateFrame
      role="alert"
      icon={AlertTriangleIcon}
      title={title}
      description={describeError(error)}
      className={className}
      action={
        onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCwIcon className="size-4" aria-hidden />
            Try again
          </Button>
        )
      }
    />
  )
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.isForbidden) return "You do not have access to this."
    if (error.status === 404) return "This no longer exists."
    if (error.status >= 500)
      return "The server is having trouble. Try again in a moment."
    return typeof error.detail === "string" ? error.detail : error.message
  }
  return "Check your connection and try again."
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  title: string
  description?: string
  action?: ReactNode
  icon?: LucideIcon
  className?: string
}) {
  return (
    <StateFrame
      icon={icon}
      title={title}
      description={description}
      action={action}
      className={className}
    />
  )
}
