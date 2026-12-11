import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"
import { z } from "zod"

import { PagesDirectoryScreen } from "@/components/routes/my/pages"

const pagesSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  /** Omitted for the default, "votes" (Most voted). */
  sort: z
    .enum(["updated", "newest", "name"])
    .optional()
    .catch(undefined),
})

export type PagesSearch = z.infer<typeof pagesSearchSchema>

/** `my.nuspace.kz/pages`: browsable Pages directory. */
export const Route = createFileRoute("/_app/_account/my/pages/")({
  validateSearch: pagesSearchSchema,
  component: PagesRoute,
})

function PagesRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const onSearchChange = useCallback(
    (updater: (previous: PagesSearch) => PagesSearch, replace = false) => {
      void navigate({ search: updater, replace })
    },
    [navigate]
  )

  return <PagesDirectoryScreen search={search} onSearchChange={onSearchChange} />
}
