import { createFileRoute, notFound } from "@tanstack/react-router"

import { ApiError } from "@/api/client"
import { TemplatePreviewScreen } from "@/components/routes/my/t/$slug"
import { NotFound } from "@/components/shared/not-found"
import { pageTemplateQueryOptions } from "@/lib/pages"

/** `my.nuspace.kz/t/<slug>`: chromeless public curated Template preview. */
export const Route = createFileRoute("/_app/_account/my/t/$slug/")({
  staticData: { shell: { bare: true } },
  loader: async ({ context, params }) => {
    try {
      return await context.queryClient.ensureQueryData(
        pageTemplateQueryOptions(params.slug)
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
      title="Template not found"
      description="We couldn’t find a curated template at that address."
    />
  ),
  component: TemplatePreviewRoute,
})

function TemplatePreviewRoute() {
  const { slug } = Route.useParams()

  return <TemplatePreviewScreen slug={slug} />
}
