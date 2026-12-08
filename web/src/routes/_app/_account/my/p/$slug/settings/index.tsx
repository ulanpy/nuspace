import { createFileRoute, notFound, redirect } from "@tanstack/react-router"
import { useCallback } from "react"
import { z } from "zod"

import { ApiError } from "@/api/client"
import { SignInGate } from "@/components/layouts/account/sign-in-gate"
import { PageSettingsScreen } from "@/components/routes/my/p/$slug/settings"
import { pageDetailQueryOptions } from "@/lib/pages"
import {
  DEFAULT_PAGE_SIZE,
  PAGE_ADMIN_SORTS,
  PAGE_SETTINGS_TABS,
  PAGE_SIZES,
} from "@/lib/pages/constants"

const pageSettingsSearchSchema = z.object({
  tab: z.enum(PAGE_SETTINGS_TABS).catch("general").default("general"),
  page: z.coerce.number().int().min(1).catch(1).default(1),
  size: z.coerce
    .number()
    .refine((value) => (PAGE_SIZES as readonly number[]).includes(value))
    .catch(DEFAULT_PAGE_SIZE)
    .default(DEFAULT_PAGE_SIZE),
  sort: z.enum(PAGE_ADMIN_SORTS).optional(),
  order: z.enum(["asc", "desc"]).optional(),
})

export type PageSettingsSearch = z.infer<typeof pageSettingsSearchSchema>

/** `my.nuspace.kz/p/<slug>/settings`: Page details, banner, visibility, and admins. */
export const Route = createFileRoute("/_app/_account/my/p/$slug/settings/")({
  staticData: { shell: { activeSection: "profile" } },
  validateSearch: pageSettingsSearchSchema,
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
  component: PageSettingsRoute,
})

function PageSettingsRoute() {
  const { slug } = Route.useParams()
  const loaderData = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const onSearchChange = useCallback(
    (updater: (previous: PageSettingsSearch) => PageSettingsSearch) => {
      void navigate({ search: updater })
    },
    [navigate]
  )

  return (
    <SignInGate>
      {loaderData ? (
        <PageSettingsScreen
          slug={slug}
          search={search}
          onSearchChange={onSearchChange}
        />
      ) : null}
    </SignInGate>
  )
}
