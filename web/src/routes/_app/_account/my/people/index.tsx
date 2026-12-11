import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"
import { z } from "zod"

import { PeopleDirectoryScreen } from "@/components/routes/my/people"

const peopleSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  /** Omitted for the default, "name" (Name A-Z). */
  sort: z.enum(["newest"]).optional().catch(undefined),
})

export type PeopleSearch = z.infer<typeof peopleSearchSchema>

/** `my.nuspace.kz/people`: public People directory. */
export const Route = createFileRoute("/_app/_account/my/people/")({
  validateSearch: peopleSearchSchema,
  component: PeopleRoute,
})

function PeopleRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const onSearchChange = useCallback(
    (updater: (previous: PeopleSearch) => PeopleSearch, replace = false) => {
      void navigate({ search: updater, replace })
    },
    [navigate]
  )

  return <PeopleDirectoryScreen search={search} onSearchChange={onSearchChange} />
}
