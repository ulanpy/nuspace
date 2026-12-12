import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { LogOutIcon, SettingsIcon, UserIcon } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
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
  const initial = (user.given_name || user.name || user.handle)
    .charAt(0)
    .toUpperCase()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Account: ${user.name}`}
            className="inline-flex size-10 items-center justify-center rounded-full transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-8"
          >
            <Avatar className="size-8 rounded-full">
              {user.picture ? <AvatarImage src={user.picture} alt="" /> : null}
              <AvatarFallback className="bg-primary text-body font-medium text-primary-foreground">
                {initial}
              </AvatarFallback>
            </Avatar>
          </button>
        }
      />
      <DropdownMenuContent align="end" className="w-64 p-2">
        <div className="flex items-center gap-3 p-2">
          <Avatar className="size-9 shrink-0 rounded-full">
            {user.picture ? <AvatarImage src={user.picture} alt="" /> : null}
            <AvatarFallback className="bg-primary text-body font-medium text-primary-foreground">
              {initial}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-semibold text-foreground">
              {user.name}
            </p>
            <p className="truncate text-caption text-muted-foreground">
              @{user.handle}
            </p>
          </div>
        </div>

        <DropdownMenuSeparator className="-mx-2 my-1.5" />

        <DropdownMenuGroup className="space-y-0.5">
          <DropdownMenuItem
            nativeButton={false}
            render={
              <Link to="/my/u/$handle" params={{ handle: user.handle }} />
            }
            className="gap-2.5 rounded-control p-2 text-body"
          >
            <span
              aria-hidden
              className="inline-grid size-7 shrink-0 place-items-center rounded-tile bg-muted text-muted-foreground"
            >
              <UserIcon className="size-4" />
            </span>
            <span>My Profile</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            nativeButton={false}
            render={<Link to="/my/settings" />}
            className="gap-2.5 rounded-control p-2 text-body"
          >
            <span
              aria-hidden
              className="inline-grid size-7 shrink-0 place-items-center rounded-tile bg-muted text-muted-foreground"
            >
              <SettingsIcon className="size-4" />
            </span>
            <span>Settings</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator className="-mx-2 my-1.5" />

        <DropdownMenuItem
          variant="destructive"
          className="gap-2.5 rounded-control p-2 text-body"
          disabled={logout.isPending}
          onClick={() => {
            logout.mutate()
          }}
        >
          <span
            aria-hidden
            className="inline-grid size-7 shrink-0 place-items-center rounded-tile bg-destructive/10 text-destructive"
          >
            <LogOutIcon className="size-4" />
          </span>
          <span>{logout.isPending ? "Signing out…" : "Sign out"}</span>
        </DropdownMenuItem>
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

  if (isPending) return <div className="size-10 sm:size-8" aria-hidden />
  return session ? <AccountMenu user={session.user} /> : <SignIn />
}
