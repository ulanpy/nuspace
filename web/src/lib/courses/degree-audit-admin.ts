import { queryOptions } from "@tanstack/react-query"

import { api, unwrap } from "@/api/client"
import { qk } from "@/api/query-keys"
import type { components } from "@/api/schema"

export type DegreeRequirementAdmin =
  components["schemas"]["DegreeRequirementAdmin"]
export type DegreeRequirementUpsert =
  components["schemas"]["DegreeRequirementUpsert"]
export type DegreeSpecialRequirementAdmin =
  components["schemas"]["DegreeSpecialRequirementAdmin"]
export type DegreeSpecialRequirementUpsert =
  components["schemas"]["DegreeSpecialRequirementUpsert"]
export type DegreeAuditProgramAdmin =
  components["schemas"]["DegreeAuditProgramAdmin"]
export type YearUpsert = components["schemas"]["YearUpsert"]
export type ProgramUpsert = components["schemas"]["ProgramUpsert"]

export function adminDegreeAuditYearsQueryOptions() {
  return queryOptions({
    queryKey: qk.courses.adminDegreeAudit.years(),
    queryFn: () => unwrap(api.GET("/degree-audit/admin/years")),
  })
}

export function adminDegreeAuditProgramsQueryOptions(
  programType?: string,
  year?: string | null
) {
  return queryOptions({
    queryKey: [
      ...qk.courses.adminDegreeAudit.programs(),
      programType ?? "",
      year ?? "",
    ] as const,
    queryFn: () =>
      unwrap(
        api.GET("/degree-audit/admin/programs", {
          params: { query: { program_type: programType, year: year ?? null } },
        })
      ),
  })
}

export function adminDegreeAuditRequirementsQueryOptions(
  programType: string,
  programName: string,
  year: string | null
) {
  return queryOptions({
    queryKey: qk.courses.adminDegreeAudit.requirements(
      programType,
      programName,
      year
    ),
    queryFn: () =>
      unwrap(
        api.GET("/degree-audit/admin/requirements", {
          params: {
            query: {
              program_type: programType,
              program_name: programName,
              year: year ?? null,
            },
          },
        })
      ),
    enabled: programName.length > 0,
  })
}

export function adminDegreeAuditSpecialQueryOptions() {
  return queryOptions({
    queryKey: qk.courses.adminDegreeAudit.special(),
    queryFn: () => unwrap(api.GET("/degree-audit/admin/special")),
  })
}

// --- Mutations -------------------------------------------------------------

export function createAdminYear(payload: YearUpsert) {
  return unwrap(api.POST("/degree-audit/admin/years", { body: payload }))
}

export function deleteAdminYear(year: string) {
  return unwrap(
    api.DELETE("/degree-audit/admin/years/{year}", {
      params: { path: { year } },
    })
  )
}

export function createAdminProgram(payload: ProgramUpsert) {
  return unwrap(api.POST("/degree-audit/admin/programs", { body: payload }))
}

export function deleteAdminProgram(programId: number) {
  return unwrap(
    api.DELETE("/degree-audit/admin/programs/{program_id}", {
      params: { path: { program_id: programId } },
    })
  )
}

export function upsertAdminRequirement(
  payload: DegreeRequirementUpsert,
  id?: number
) {
  if (id != null) {
    return unwrap(
      api.PUT("/degree-audit/admin/requirements/{requirement_id}", {
        params: { path: { requirement_id: id } },
        body: payload,
      })
    )
  }
  return unwrap(api.POST("/degree-audit/admin/requirements", { body: payload }))
}

export function deleteAdminRequirement(id: number) {
  return unwrap(
    api.DELETE("/degree-audit/admin/requirements/{requirement_id}", {
      params: { path: { requirement_id: id } },
    })
  )
}

export function upsertAdminSpecial(
  payload: DegreeSpecialRequirementUpsert,
  id?: number
) {
  if (id != null) {
    return unwrap(
      api.PUT("/degree-audit/admin/special/{special_id}", {
        params: { path: { special_id: id } },
        body: payload,
      })
    )
  }
  return unwrap(api.POST("/degree-audit/admin/special", { body: payload }))
}

export function deleteAdminSpecial(id: number) {
  return unwrap(
    api.DELETE("/degree-audit/admin/special/{special_id}", {
      params: { path: { special_id: id } },
    })
  )
}
