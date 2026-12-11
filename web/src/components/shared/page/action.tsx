import type { ReactNode } from "react"
import { Link, type LinkProps } from "@tanstack/react-router"
import type { LucideIcon } from "lucide-react"

import { Button, buttonVariants } from "@/components/ui/button"

export interface PageActionProps {
  /** The action's icon. A button without one is a word, not an action. */
  icon: LucideIcon
  children: ReactNode
  /** Internal router destination. */
  to?: LinkProps["to"]
  params?: Record<string, string>
  /** External destination. */
  href?: string
  onClick?: () => void
  /**
   * `default` is the one main action on a screen, filled. `secondary` is for
   * the second one, beside it.
   */
  variant?: "default" | "secondary"
}

export function PageAction({
  icon: Icon,
  children,
  to,
  params,
  href,
  onClick,
  variant = "default",
}: PageActionProps) {
  if (to) {
    return (
      <Button
        variant={variant}
        nativeButton={false}
        render={<Link to={to} params={params} />}
      >
        <Icon aria-hidden />
        {children}
      </Button>
    )
  }

  if (href) {
    return (
      <a href={href} className={buttonVariants({ variant })}>
        <Icon aria-hidden />
        {children}
      </a>
    )
  }

  return (
    <Button variant={variant} onClick={onClick}>
      <Icon aria-hidden />
      {children}
    </Button>
  )
}
