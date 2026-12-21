import { createFileRoute } from "@tanstack/react-router"

import { DegreeAuditAdminScreen } from "@/components/routes/courses/admin/degree-audit"

export const Route = createFileRoute("/_app/courses/admin/degree-audit")({
  component: DegreeAuditAdminScreen,
})
