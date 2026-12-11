import { createFileRoute, redirect } from "@tanstack/react-router"

import { sessionQueryOptions } from "@/lib/user"

/**
 * `my.nuspace.kz/`: signed-in Members land on their own Profile (`/u/<handle>`),
 * while Guests go straight to the public People directory (`/people`).
 */
export const Route = createFileRoute("/_app/_account/my/")({
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.ensureQueryData(
      sessionQueryOptions
    )
    if (session) {
      throw redirect({
        to: "/my/u/$handle",
        params: { handle: session.user.handle },
        replace: true,
      })
    }
    throw redirect({ to: "/my/people", replace: true })
  },
})
