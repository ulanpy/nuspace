import {
  BookOpenIcon,
  CalendarDaysIcon,
  GraduationCapIcon,
  LibraryIcon,
  ShieldCheckIcon,
} from "lucide-react"

import type { RailSection } from "@/components/layouts/site"

/**
 * The `courses` host's rail: `My courses`, `Course catalog`, `Schedule builder`,
 * `Degree audit`, plus the admin-only `Degree audit admin` entry.
 */
export const COURSES_SECTIONS: readonly RailSection[] = [
  {
    id: "my-courses",
    to: "/courses",
    label: "My courses",
    icon: BookOpenIcon,
    exact: true,
  },
  {
    id: "catalog",
    to: "/courses/stats",
    label: "Course catalog",
    icon: LibraryIcon,
  },
  {
    id: "planner",
    to: "/courses/planner",
    label: "Schedule builder",
    icon: CalendarDaysIcon,
  },
  {
    id: "audit",
    to: "/courses/audit",
    label: "Degree audit",
    icon: GraduationCapIcon,
  },
  {
    id: "degree-audit-admin",
    to: "/courses/admin/degree-audit",
    label: "Degree audit admin",
    icon: ShieldCheckIcon,
    adminOnly: true,
    dividerBefore: true,
  },
]
