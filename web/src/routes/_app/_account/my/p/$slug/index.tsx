import { createFileRoute, notFound, redirect } from "@tanstack/react-router"

import { ApiError } from "@/api/client"
import { apiErrorMessage } from "@/api/errors"
import { qk } from "@/api/query-keys"
import { PageViewScreen } from "@/components/routes/my/p/$slug"
import { NotFound } from "@/components/shared/not-found"
import {
  acceptPageAdminLink,
  pageDetailQueryOptions,
  type AdminLinkAcceptResult,
} from "@/lib/pages"
import { currentBrowserPath, loginHref } from "@/lib/user"

export type AdminRedemptionOutcome =
  | { kind: "accepted"; status: AdminLinkAcceptResult["status"] }
  | { kind: "error"; message: string }

/** `my.nuspace.kz/p/<slug>`: chromeless rendered Page. */
export const Route = createFileRoute("/_app/_account/my/p/$slug/")({
  staticData: { shell: { bare: true } },
  validateSearch: (search: Record<string, unknown>): { admin?: string } => ({
    admin: typeof search.admin === "string" ? search.admin : undefined,
  }),
  loaderDeps: ({ search }) => ({ admin: search.admin }),
  beforeLoad: ({ context, search }) => {
    if (search.admin && !context.session) {
      throw redirect({
        href: loginHref({
          returnTo: currentBrowserPath(window.location),
          origin: window.location.origin,
        }),
        reloadDocument: true,
      })
    }
  },
  loader: async ({ context, params, deps }) => {
    let redemption: AdminRedemptionOutcome | undefined
    if (deps.admin && context.session) {
      try {
        const result = await acceptPageAdminLink(deps.admin)
        redemption = { kind: "accepted", status: result.status }
        await context.queryClient.invalidateQueries({ queryKey: qk.pages.all() })
        await context.queryClient.invalidateQueries({
          queryKey: qk.profiles.details(),
        })
      } catch (error) {
        redemption = {
          kind: "error",
          message: apiErrorMessage(error, "This admin link is no longer valid."),
        }
      }
    }

    try {
      const page = await context.queryClient.ensureQueryData(
        pageDetailQueryOptions(params.slug)
      )
      return { page, redemption }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        throw notFound()
      }
      throw error
    }
  },
  notFoundComponent: () => (
    <NotFound
      title="Page not found"
      description="We couldn’t find a page at that address. It may be private, or the address may have changed."
    />
  ),
  component: PageViewRoute,
})

function PageViewRoute() {
  const { slug } = Route.useParams()
  const { admin } = Route.useSearch()
  const { redemption } = Route.useLoaderData()

  return (
    <PageViewScreen
      slug={slug}
      hasAdminToken={Boolean(admin)}
      redemption={redemption}
    />
  )
}
