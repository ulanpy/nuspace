import type { ReactNode } from "react"
import { LockIcon, LogInIcon } from "lucide-react"

import { useSignInHref } from "@/components/layouts/site/use-sign-in-href"
import { PageAction } from "@/components/shared/page/action"
import { EmptyState } from "@/components/shared/query/boundary"
import { useSession } from "@/hooks/use-session"

function SignInPrompt() {
  const href = useSignInHref()

  return (
    <EmptyState
      icon={LockIcon}
      title="Sign in to see this"
      description="One Nuspace sign-in covers every site."
      action={
        <PageAction icon={LogInIcon} href={href}>
          Sign in
        </PageAction>
      }
    />
  )
}

/**
 * A gated route's body. Signed out, the shell stays and this prompt takes the
 * screen's place, rather than the route redirecting away from the address the
 * visitor asked for. Wrap the screen, not its parts: a screen that reads the
 * signed-in user must not render at all without one.
 */
export function SignInGate({ children }: { children: ReactNode }) {
  const session = useSession()

  return session ? children : <SignInPrompt />
}
