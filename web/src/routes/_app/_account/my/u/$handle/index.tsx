import { createFileRoute, notFound } from "@tanstack/react-router"
import { useCallback } from "react"
import { z } from "zod"

import { ApiError } from "@/api/client"
import { ProfileScreen } from "@/components/routes/my/u/$handle"
import { NotFound } from "@/components/shared/not-found"
import { profileQueryOptions } from "@/lib/profiles"

const profileSearchSchema = z.object({
  /** My Pages tab; omitted for the default, "owner". */
  tab: z.enum(["admin", "saved"]).optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  visibility: z
    .array(z.enum(["public", "internal", "private"]))
    .optional()
    .catch(undefined),
  /** Omitted for the tab's default order. */
  sort: z
    .enum(["updated", "newest", "name", "saved"])
    .optional()
    .catch(undefined),
})

export type ProfileSearch = z.infer<typeof profileSearchSchema>

/** `my.nuspace.kz/u/<handle>`: a structured Member Profile. */
export const Route = createFileRoute("/_app/_account/my/u/$handle/")({
  validateSearch: profileSearchSchema,
  loader: async ({ context, params }) => {
    try {
      return await context.queryClient.ensureQueryData(
        profileQueryOptions(params.handle)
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
      title="Profile not found"
      description="Nobody has that handle."
    />
  ),
  component: ProfileRoute,
})

function ProfileRoute() {
  const { handle } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const onSearchChange = useCallback(
    (updater: (previous: ProfileSearch) => ProfileSearch, replace = false) => {
      void navigate({ search: updater, replace })
    },
    [navigate]
  )

  return (
    <ProfileScreen
      handle={handle}
      search={search}
      onSearchChange={onSearchChange}
    />
  )
}
