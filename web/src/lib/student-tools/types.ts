import type { TOOL_CATEGORIES } from "./constants"

type Creator = { name: string; href?: string; contact?: string }
export type StudentTool = {
  name: string
  href: string
  category: (typeof TOOL_CATEGORIES)[number]
  creators: readonly Creator[]
  screenshot?: string
  logo: string
  description: string
  keywords: readonly string[]
}
