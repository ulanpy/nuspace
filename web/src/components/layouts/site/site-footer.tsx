import { Link } from "@tanstack/react-router"
import { ExternalLink } from "@/components/shared/external-link"
import { SUPPORT_TELEGRAM } from "@/components/shared/support"

const LINK =
  "rounded-tile hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"

/**
 * The foot of every host: About on the left, the two legal routes on the
 * right. All three live on the root host; from any other host the router's
 * rewrite links them there.
 */
export function SiteFooter({ quiet = false }: { quiet?: boolean }) {
  return (
    <footer
      className={
        quiet
          ? "bg-transparent text-meta text-muted-foreground"
          : "border-t border-border bg-card text-meta text-muted-foreground"
      }
    >
      <nav
        aria-label="Footer"
        className="mx-auto flex max-w-7xl items-center gap-6 p-4 sm:px-7"
      >
        <Link to="/about" className={LINK}>
          About
        </Link>
        <div className="ml-auto flex gap-6">
          <ExternalLink href={SUPPORT_TELEGRAM.href} hideIcon className={LINK}>
            Report a bug
          </ExternalLink>
          <Link to="/privacy" className={LINK}>
            Privacy
          </Link>
          <Link to="/terms" className={LINK}>
            Terms
          </Link>
        </div>
      </nav>
    </footer>
  )
}
