import type { ComponentProps } from "react"
import { ArrowUpRightIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type ExternalLinkProps = Omit<ComponentProps<"a">, "target" | "rel"> & {
  href: string
  /** Hide the arrow where the surrounding control already says "leaves Nuspace". */
  hideIcon?: boolean
}

/**
 * A link that leaves Nuspace. The one rule: internal links open in the same
 * tab and carry no icon; links off Nuspace open a new tab and carry this arrow,
 * so a reader always knows which kind they are about to follow.
 */
export function ExternalLink({
  href,
  hideIcon = false,
  className,
  children,
  ...props
}: ExternalLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn("inline-flex items-center gap-0.5", className)}
      {...props}
    >
      {children}
      {hideIcon ? null : (
        <ArrowUpRightIcon className="size-[0.9em] shrink-0" aria-hidden />
      )}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}
