import { createFileRoute, notFound, redirect } from "@tanstack/react-router"

import { ApiError } from "@/api/client"
import { PageViewScreen } from "@/components/routes/my/p/$slug"
import { NotFound } from "@/components/shared/not-found"
import { pageDetailQueryOptions } from "@/lib/pages"
import { currentBrowserPath, loginHref } from "@/lib/user"

/** `my.nuspace.kz/p/<slug>`: chromeless rendered Page. */
export const Route = createFileRoute("/_app/_account/my/p/$slug/")({
  staticData: { shell: { bare: true } },
  validateSearch: (search: Record<string, unknown>): { admin?: string } => ({
    admin: typeof search.admin === "string" ? search.admin : undefined,
  }),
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
  loader: async ({ context, params }) => {
    try {
      return await context.queryClient.ensureQueryData(
        pageDetailQueryOptions(params.slug)
      )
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

  return <PageViewScreen slug={slug} adminToken={admin} />
}
