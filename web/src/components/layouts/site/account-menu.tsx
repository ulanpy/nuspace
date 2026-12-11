import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { LogOutIcon, UserIcon } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useLogout } from "@/hooks/use-logout"
import { sessionQueryOptions } from "@/lib/user"
import type { CurrentUser } from "@/lib/user"
import { useSignInHref } from "./use-sign-in-href"

function SignIn() {
  const href = useSignInHref()

  return (
    <a
      href={href}
      className="rounded-control px-2 py-1 text-body font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      Sign in
    </a>
  )
}

function AccountMenu({ user }: { user: CurrentUser }) {
  const logout = useLogout()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Account: ${user.name}`}
            className="rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Avatar className="size-8 rounded-full">
              {user.picture ? <AvatarImage src={user.picture} alt="" /> : null}
              <AvatarFallback className="bg-primary text-body text-primary-foreground">
                {user.given_name.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          </button>
        }
      />
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-body">
            <span className="block truncate text-foreground">{user.name}</span>
            <span className="block truncate font-normal">@{user.handle}</span>
          </DropdownMenuLabel>
          <DropdownMenuItem
            render={
              <Link to="/my/u/$handle" params={{ handle: user.handle }} />
            }
            className="justify-start gap-2 text-body"
          >
            <UserIcon className="size-4" aria-hidden />
            My Nuspace
          </DropdownMenuItem>
          <DropdownMenuItem
            className="justify-start gap-2 text-body"
            disabled={logout.isPending}
            onClick={() => {
              logout.mutate()
            }}
          >
            <LogOutIcon className="size-4" aria-hidden />
            {logout.isPending ? "Signing out…" : "Sign out"}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * The header's right-most control: the account menu, or "Sign in". Nothing
 * while the session is loading, so the bar never flashes "Sign in" at someone
 * who is signed in.
 */
export function AccountControl() {
  const { data: session, isPending } = useQuery(sessionQueryOptions)

  if (isPending) return <div className="size-8" aria-hidden />
  return session ? <AccountMenu user={session.user} /> : <SignIn />
}
