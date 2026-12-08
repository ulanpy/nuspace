import { createFileRoute, notFound, redirect } from "@tanstack/react-router"

import { ApiError } from "@/api/client"
import { SignInGate } from "@/components/layouts/account/sign-in-gate"
import { PageEditorScreen } from "@/components/routes/my/p/$slug/edit"
import { pageDetailQueryOptions } from "@/lib/pages"

/** `my.nuspace.kz/p/<slug>/edit`: full-viewport Puck editor. */
export const Route = createFileRoute("/_app/_account/my/p/$slug/edit/")({
  staticData: { shell: { bare: true } },
  loader: async ({ context, params }) => {
    if (!context.session) return null

    let page
    try {
      page = await context.queryClient.ensureQueryData(
        pageDetailQueryOptions(params.slug)
      )
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) throw notFound()
      throw error
    }

    if (!page.permissions.can_edit) {
      throw redirect({ to: "/my/p/$slug", params: { slug: params.slug } })
    }

    return { page }
  },
  component: PageEditorRoute,
})

function PageEditorRoute() {
  const { slug } = Route.useParams()
  const { queryClient } = Route.useRouteContext()

  return (
    <SignInGate>
      <PageEditorScreen slug={slug} queryClient={queryClient} />
    </SignInGate>
  )
}
