import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "@tanstack/react-router"

import "./index.css"
import { ThemeProvider } from "@/components/shared/theme/provider"
import { Toaster } from "@/components/ui/sonner"
import { queryClient } from "@/app/query-client"
import { router } from "@/app/router"
import { hostOf } from "@/lib/hosts"

// Each site wears its own colour (see `[data-site]` in index.css).
document.documentElement.dataset.site =
  hostOf(window.location.hostname)?.service.key ?? "root"

const rootElement = document.getElementById("root")
if (!rootElement) throw new Error("Root element #root not found")

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <RouterProvider router={router} />
        <Toaster />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>
)
