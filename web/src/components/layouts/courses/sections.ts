import {
  BookOpenIcon,
  CalendarDaysIcon,
  GraduationCapIcon,
  LibraryIcon,
} from "lucide-react"

export const COURSES_SECTIONS = [
  { to: "/courses", label: "My courses", icon: BookOpenIcon, exact: true },
  {
    to: "/courses/stats",
    label: "Course catalog",
    icon: LibraryIcon,
    exact: false,
  },
  {
    to: "/courses/planner",
    label: "Schedule builder",
    icon: CalendarDaysIcon,
    exact: false,
  },
  {
    to: "/courses/audit",
    label: "Degree audit",
    icon: GraduationCapIcon,
    exact: false,
  },
] as const
