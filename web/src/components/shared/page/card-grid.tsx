import type { ComponentPropsWithoutRef } from "react"

import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

const columnClasses = {
  1: "",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 xl:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
} as const

type CardGridProps = {
  columns?: keyof typeof columnClasses
} & ComponentPropsWithoutRef<"div">

/**
 * The responsive grid every card list sits in.
 *
 * `items-stretch` (not `items-start`) so a card with a banner stretches its
 * row instead of leaving a column of empty space. It only works when the
 * children are `h-full`, which `InfiniteList` now guarantees — that pairing is
 * why the ladder lives here instead of being pasted into each page.
 */
export function CardGrid({
  columns = 3,
  className,
  children,
  ...props
}: CardGridProps) {
  return (
    <div
      className={cn(
        "grid items-stretch gap-4",
        columnClasses[columns],
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

/**
 * Placeholder tiles in the same grid as the real list.
 *
 * Shape matters more than detail: a stack of full-width lines inside a
 * three-column grid is what this replaces, and it read as a broken layout
 * rather than a loading one. `banner` is the events card — an image on top,
 * lines under it — so a loading events page does not resize when the posters
 * arrive.
 */
export function CardGridSkeleton({
  columns = 3,
  count = 6,
  variant = "default",
}: {
  columns?: keyof typeof columnClasses
  count?: number
  variant?: "default" | "banner" | "compact"
}) {
  if (variant === "compact") {
    return (
      <CardGrid columns={columns} aria-hidden>
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="flex items-center gap-2 sm:gap-2.5">
            <div className="flex w-9 shrink-0 flex-col items-center gap-1.5">
              <Skeleton className="size-4 rounded-sm" />
              <Skeleton className="h-3 w-5" />
              <Skeleton className="size-4 rounded-sm" />
            </div>
            <Card className="min-w-0 flex-1 gap-0 p-3">
              <div className="flex items-start gap-3">
                <Skeleton className="aspect-video w-24 shrink-0 self-center rounded-md sm:w-28" />
                <div className="min-w-0 flex-1 space-y-1">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-6 w-1/3" />
                  <Skeleton className="h-10 w-3/4" />
                </div>
                <Skeleton className="size-7 shrink-0 rounded-md" />
              </div>
            </Card>
          </div>
        ))}
      </CardGrid>
    )
  }

  if (variant === "banner") {
    return (
      <CardGrid columns={columns} aria-hidden>
        {Array.from({ length: count }, (_, index) => (
          <Card key={index} className="gap-0 p-0">
            <Skeleton className="aspect-3/4 w-full rounded-none" />
            <div className="space-y-3 p-4">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          </Card>
        ))}
      </CardGrid>
    )
  }

  return (
    <CardGrid columns={columns} aria-hidden>
      {Array.from({ length: count }, (_, index) => (
        <Card key={index} size="sm" className="gap-3">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </Card>
      ))}
    </CardGrid>
  )
}
