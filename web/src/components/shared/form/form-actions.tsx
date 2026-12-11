import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

interface FormActionsProps {
  /** A destructive action, kept apart on the left (desktop) or last (mobile). */
  start?: ReactNode
  className?: string
  /** Secondary actions first, the primary action last. */
  children: ReactNode
}

/**
 * The one action row: right-aligned on desktop with the primary button
 * rightmost, full-width stacked on mobile with the primary on top.
 */
export function FormActions({ start, className, children }: FormActionsProps) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:items-center",
        start ? "sm:justify-between" : "sm:justify-end",
        className
      )}
    >
      {start ? (
        <div className="flex flex-col gap-2 sm:flex-row [&>button]:w-full sm:[&>button]:w-auto">
          {start}
        </div>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row [&>button]:w-full sm:[&>button]:w-auto">
        {children}
      </div>
    </div>
  )
}
