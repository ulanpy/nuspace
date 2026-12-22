import { createFileRoute } from "@tanstack/react-router"

import { ToolsScreen } from "@/components/routes/tools"

export const Route = createFileRoute("/_public/tools/")({
  component: ToolsRoute,
})

function ToolsRoute() {
  return <ToolsScreen />
}
